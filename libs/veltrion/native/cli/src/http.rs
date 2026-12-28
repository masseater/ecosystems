use std::io::{self, ErrorKind, Read};
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use ureq::config::Config;
use ureq::tls::{Certificate, RootCerts, TlsConfig};
use ureq::unversioned::resolver::DefaultResolver;
use ureq::unversioned::transport::{ConnectProxyConnector, Connector, RustlsConnector};
use ureq::{Agent, AsSendBody, BodyReader, Error, Proxy, http};
use url::Url;

use crate::io::Lookup;
use crate::proxy;
use crate::socket::{Dial, Dialed, Line, Open};
use crate::wire::{Body, Broken, Reply, Request, Wire};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
const LARGEST_LEFTOVER: u64 = 1 << 16;

struct Stream {
    reader: BodyReader<'static>,
    line: Arc<Line>,
}

impl Read for Stream {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        self.reader
            .read(buffer)
            .map_err(|error| match Error::from(error) {
                Error::Timeout(_) => ErrorKind::TimedOut.into(),
                other => other.into_io(),
            })
    }
}

impl Body for Stream {
    fn settle(&mut self) {
        self.line.hurried.store(true, Ordering::Relaxed);
        let _ = io::copy(&mut self.by_ref().take(LARGEST_LEFTOVER), &mut io::sink());
        self.line.hurried.store(false, Ordering::Relaxed);
    }
}

pub struct Http<'a> {
    env: &'a Lookup<'a>,
    line: Arc<Line>,
    agent: Option<(String, Agent)>,
}

fn tls() -> Result<TlsConfig, Broken> {
    let roots: Vec<Certificate<'static>> = rustls_native_certs::load_native_certs()
        .certs
        .iter()
        .map(|found| Certificate::from_der(found).to_owned())
        .collect();
    if roots.is_empty() {
        return Err(Broken::Untrusting);
    }
    let provider = rustls::crypto::aws_lc_rs::default_provider();
    Ok(TlsConfig::builder()
        .root_certs(RootCerts::Specific(Arc::new(roots)))
        .unversioned_rustls_crypto_provider(Arc::new(provider))
        .build())
}

impl<'a> Http<'a> {
    pub fn new(env: &'a Lookup<'a>) -> Self {
        Self {
            env,
            line: Arc::default(),
            agent: None,
        }
    }

    fn agent(&mut self, url: &Url) -> Result<Agent, Broken> {
        if let Some((scheme, agent)) = &self.agent
            && scheme == url.scheme()
        {
            return Ok(agent.clone());
        }
        let proxy = proxy::for_url(url, self.env)
            .map(|through| Proxy::new(&through))
            .transpose()
            .map_err(|_| Broken::Connect)?;
        let mut config = Config::builder()
            .http_status_as_error(false)
            .max_redirects(0)
            .max_redirects_will_error(false)
            .user_agent("")
            .accept("")
            .accept_encoding("")
            .output_buffer_size(1 << 14)
            .input_buffer_size(1 << 15)
            .timeout_connect(Some(CONNECT_TIMEOUT))
            .proxy(proxy);
        if url.scheme() == "https" {
            config = config.tls_config(tls()?);
        }
        let connector = Dial(Arc::clone(&self.line))
            .chain(ConnectProxyConnector::default())
            .chain(Open(Arc::clone(&self.line)))
            .chain(RustlsConnector::default())
            .chain(Dialed(Arc::clone(&self.line)));
        let agent = Agent::with_parts(config.build(), connector, DefaultResolver::default());
        self.agent = Some((url.scheme().to_owned(), agent.clone()));
        Ok(agent)
    }

    fn broken(&self, error: &Error) -> Broken {
        let dialing = self.line.dialing.swap(0, Ordering::Relaxed) > 0;
        match error {
            Error::Timeout(_) => Broken::Timeout,
            Error::HostNotFound | Error::ConnectionFailed => Broken::Connect,
            _ if dialing => Broken::Connect,
            _ => Broken::Request,
        }
    }
}

fn limited<S: AsSendBody>(
    agent: &Agent,
    request: http::Request<S>,
    left: Option<Duration>,
) -> http::Request<S> {
    match left {
        Some(left) => agent
            .configure_request(request)
            .timeout_global(Some(left))
            .build(),
        None => request,
    }
}

impl Wire for Http<'_> {
    fn wait(&mut self, delay: Duration) {
        std::thread::sleep(delay);
    }

    fn send(&mut self, request: &Request<'_>) -> Result<Reply, Broken> {
        let agent = self.agent(request.url)?;
        let mut built = http::Request::builder()
            .method(request.method.clone())
            .uri(request.url.as_str())
            .body(())
            .map_err(|_| Broken::Request)?;
        built.headers_mut().clone_from(request.headers);
        let left = request
            .until
            .map(|until| until.saturating_duration_since(Instant::now()));
        let sent = if request.body.is_empty() {
            agent.run(limited(&agent, built, left))
        } else {
            agent.run(limited(&agent, built.map(|()| request.body), left))
        };
        let answer = sent.map_err(|error| self.broken(&error))?;
        let (head, body) = answer.into_parts();
        Ok(Reply {
            status: head.status.as_u16(),
            headers: head.headers,
            body: Box::new(Stream {
                reader: body.into_reader(),
                line: Arc::clone(&self.line),
            }),
        })
    }
}

#[cfg(test)]
mod tests {
    use std::io::Write as _;
    use std::net::TcpListener;

    use ureq::http::{HeaderMap, Method};

    use super::*;

    fn told(url: &str, proxy: Option<&str>) -> Broken {
        let env = |name: &str| (name == "ALL_PROXY").then(|| proxy.map(str::to_owned))?;
        let sent = Http::new(&env).send(&Request {
            method: Method::GET,
            url: &Url::parse(url).unwrap(),
            headers: &HeaderMap::new(),
            body: b"",
            until: None,
        });
        sent.err().unwrap()
    }

    fn answering(answer: &'static str) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let _ = stream.read(&mut [0; 1024]);
            let _ = stream.write_all(answer.as_bytes());
        });
        format!("http://{address}/")
    }

    #[test]
    fn tells_a_refused_connection_from_a_failed_request() {
        let closed = TcpListener::bind("127.0.0.1:0")
            .unwrap()
            .local_addr()
            .unwrap();
        assert_eq!(told(&format!("http://{closed}/"), None), Broken::Connect);
        assert_eq!(told(&answering("nonsense\r\n\r\n"), None), Broken::Request);
    }

    #[test]
    fn reports_a_proxy_that_refuses_the_tunnel_as_no_connection() {
        let proxy = answering("HTTP/1.1 403 Forbidden\r\n\r\n");
        assert_eq!(
            told("https://refused.example/", Some(&proxy)),
            Broken::Connect
        );
    }
}
