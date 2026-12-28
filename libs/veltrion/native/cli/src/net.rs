use std::io::{ErrorKind, Read};
use std::time::{Duration, Instant};

use ureq::http::header::{
    ACCEPT, AUTHORIZATION, CONTENT_ENCODING, CONTENT_LENGTH, CONTENT_TYPE, COOKIE, LOCATION,
};
use ureq::http::{HeaderMap, HeaderValue, Method};
use url::Url;

use crate::auth::{self, Applied};
use crate::embed::Config;
use crate::fail::Fail;
use crate::io::Lookup;
use crate::wire::{Body, Broken, Reply, Request, Wire};

const MAX_REDIRECTS: usize = 10;
pub const LARGEST_BODY: u64 = 16 * 1024 * 1024;

pub struct Net<'a> {
    wire: &'a mut dyn Wire,
    applied: Applied,
    host: String,
    leftover: Option<Box<dyn Body>>,
    redirected: Option<String>,
}

fn stays(allowed: &Url, target: &Url) -> bool {
    allowed.host_str() == target.host_str()
        && (target.scheme() == allowed.scheme() || target.scheme() == "https")
}

fn shown(allowed: &Url, target: &Url) -> String {
    let host = target.host_str().unwrap_or_default();
    if allowed.host_str() == Some(host) {
        format!("{}://{host}", target.scheme())
    } else {
        host.to_owned()
    }
}

fn target_of(from: &Url, reply: &Reply) -> Option<Url> {
    if !matches!(reply.status, 301 | 302 | 303 | 307 | 308) {
        return None;
    }
    let location = str::from_utf8(reply.headers.get(LOCATION)?.as_bytes()).ok()?;
    from.join(location).ok()
}

pub fn read_whole(body: &mut dyn Body) -> Result<Vec<u8>, Broken> {
    let mut bytes = Vec::new();
    match body.take(LARGEST_BODY + 1).read_to_end(&mut bytes) {
        Ok(_) if bytes.len() as u64 <= LARGEST_BODY => Ok(bytes),
        Err(error) if error.kind() == ErrorKind::TimedOut => Err(Broken::Timeout),
        _ => Err(Broken::Request),
    }
}

impl<'a> Net<'a> {
    pub fn new(config: &Config, env: &Lookup<'_>, wire: &'a mut dyn Wire) -> Result<Self, Fail> {
        let host = config.host();
        let applied = auth::apply(&config.auth, &config.url, &host, &config.name, env)?;
        Ok(Self {
            wire,
            applied,
            host,
            leftover: None,
            redirected: None,
        })
    }

    pub fn headers(&self) -> HeaderMap {
        self.applied.headers.clone()
    }

    pub fn wait(&mut self, delay: Duration) {
        self.wire.wait(delay);
    }

    pub fn keep(&mut self, leftover: Box<dyn Body>) {
        self.leftover = Some(leftover);
    }

    pub fn send(
        &mut self,
        mut method: Method,
        mut headers: HeaderMap,
        mut body: &[u8],
        until: Option<Instant>,
    ) -> Result<Reply, Broken> {
        let mut url = self.applied.url.clone();
        let mut sent = 0;
        loop {
            if let Some(mut leftover) = self.leftover.take() {
                leftover.settle();
            }
            let reply = self.wire.send(&Request {
                method: method.clone(),
                url: &url,
                headers: &headers,
                body,
                until,
            })?;
            sent += 1;
            let Some(target) = target_of(&url, &reply) else {
                return Ok(reply);
            };
            if !stays(&self.applied.url, &target) {
                self.redirected = Some(shown(&self.applied.url, &target));
                return Ok(reply);
            }
            if sent == MAX_REDIRECTS {
                return Ok(reply);
            }
            if reply.status == 303 || (reply.status <= 302 && method == Method::POST) {
                method = Method::GET;
                body = &[];
                for name in [CONTENT_TYPE, CONTENT_LENGTH, CONTENT_ENCODING] {
                    headers.remove(name);
                }
            }
            if target.port_or_known_default() != url.port_or_known_default() {
                headers.remove(AUTHORIZATION);
                headers.remove(COOKIE);
            }
            url = target;
            self.leftover = Some(reply.body);
        }
    }

    fn redirect_fail(&self, cli: &str, target: &str) -> Fail {
        let over = if target.starts_with("http://") {
            " over https"
        } else {
            ""
        };
        Fail::new(
            format!(
                "{host} redirected to {target}; requests go only to {host}{over}, so the redirect was not followed.",
                host = self.host,
            ),
            format!("{cli} auth"),
        )
    }

    fn refused(&self, config: &Config, status: u16) -> Fail {
        let names: Vec<&str> = config.auth.iter().map(auth::Auth::env).collect();
        let formats: Vec<String> = config.auth.iter().map(auth::Auth::format).collect();
        let detail = if names.is_empty() {
            "This CLI sends no credentials.".to_owned()
        } else {
            format!(
                "Check that the Network Secret for {} allows host {} with Auth format {}.",
                names.join(", "),
                self.host,
                formats.join(", ")
            )
        };
        Fail::new(
            format!(
                "{} refused the credentials (HTTP {status}). {detail}",
                self.host
            ),
            format!("{} auth", config.name),
        )
    }

    pub fn diagnose(&mut self, config: &Config) -> Fail {
        let cli = &config.name;
        let host = self.host.clone();
        if let Some(target) = &self.redirected {
            return self.redirect_fail(cli, target);
        }
        let mut headers = self.headers();
        headers.insert(
            ACCEPT,
            HeaderValue::from_static("application/json, text/event-stream"),
        );
        headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
        let ping = br#"{"jsonrpc":"2.0","id":0,"method":"ping"}"#;
        let reply = match self.send(Method::POST, headers, ping, None) {
            Ok(reply) => reply,
            Err(broken) => {
                let reason = match broken {
                    Broken::Untrusting => {
                        return Fail::bare(
                            "No trusted certificates found. Point SSL_CERT_FILE at a CA bundle.",
                        );
                    }
                    Broken::Timeout => "timed out",
                    Broken::Connect => "could not connect",
                    Broken::Request => "the request failed",
                };
                return Fail::new(format!("{host}: {reason}."), format!("{cli} auth"));
            }
        };
        if let Some(target) = &self.redirected {
            return self.redirect_fail(cli, target);
        }
        match reply.status {
            status @ (401 | 403) => self.refused(config, status),
            status @ 300..=399 => Fail::new(
                format!("{host} answered a redirect (HTTP {status}) that was not followed."),
                format!("{cli} auth"),
            ),
            status => Fail::new(
                format!("{host} did not complete the MCP exchange (HTTP {status})."),
                format!("{cli} --help"),
            ),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn never_leaves_the_host_or_https() {
        let allowed = Url::parse("https://mcp.example.com/mcp").unwrap();
        let local = Url::parse("http://127.0.0.1:8080/mcp").unwrap();
        let to = |from: &Url, target: &str| {
            let target = Url::parse(target).unwrap();
            stays(from, &target)
                .then_some(())
                .ok_or_else(|| shown(from, &target))
        };
        assert_eq!(to(&allowed, "https://mcp.example.com/mcp/"), Ok(()));
        assert_eq!(to(&allowed, "https://mcp.example.com:8443/mcp"), Ok(()));
        assert_eq!(
            to(&allowed, "http://mcp.example.com/mcp"),
            Err("http://mcp.example.com".to_owned())
        );
        assert_eq!(
            to(&allowed, "https://example.com/mcp"),
            Err("example.com".to_owned())
        );
        assert_eq!(to(&local, "http://127.0.0.1:9090/mcp"), Ok(()));
        assert_eq!(to(&local, "https://127.0.0.1/mcp"), Ok(()));
        assert_eq!(
            to(&local, "http://localhost:8080/mcp"),
            Err("localhost".to_owned())
        );
    }
}
