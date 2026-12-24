use std::sync::{Arc, Mutex};
use std::time::Duration;

use reqwest::Url;
use reqwest::header::{ACCEPT, CONTENT_TYPE, HeaderMap, HeaderValue};
use reqwest::redirect::Policy;

use crate::auth::{self, Applied, Lookup};
use crate::embed::Config;
use crate::fail::Fail;

const MAX_REDIRECTS: usize = 10;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);

pub type Redirected = Arc<Mutex<Option<String>>>;

pub struct Net {
    pub client: reqwest::Client,
    pub redirected: Redirected,
    pub applied: Applied,
    pub host: String,
}

fn tls(https: bool) -> Result<rustls::ClientConfig, Fail> {
    let mut roots = rustls::RootCertStore::empty();
    for certificate in rustls_native_certs::load_native_certs().certs {
        let _ = roots.add(certificate);
    }
    if https && roots.is_empty() {
        return Err(Fail::bare(
            "No trusted certificates found. Point SSL_CERT_FILE at a CA bundle.",
        ));
    }
    let provider = Arc::new(rustls::crypto::aws_lc_rs::default_provider());
    let mut config = rustls::ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .map_err(|_| Fail::bare("TLS setup failed."))?
        .with_root_certificates(roots)
        .with_no_client_auth();
    config.alpn_protocols = vec![b"h2".to_vec(), b"http/1.1".to_vec()];
    Ok(config)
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

pub fn connect(config: &Config, env: &Lookup<'_>) -> Result<Net, Fail> {
    let host = config.host();
    let applied = auth::apply(&config.auth, &config.url, &host, &config.name, env)?;
    let redirected: Redirected = Arc::new(Mutex::new(None));
    let seen = Arc::clone(&redirected);
    let allowed = Url::parse(&applied.url).map_err(|_| Fail::bare("The URL is not valid."))?;
    let policy = Policy::custom(move |attempt| {
        if !stays(&allowed, attempt.url()) {
            if let Ok(mut slot) = seen.lock() {
                *slot = Some(shown(&allowed, attempt.url()));
            }
            return attempt.stop();
        }
        if attempt.previous().len() >= MAX_REDIRECTS {
            return attempt.stop();
        }
        attempt.follow()
    });
    let client = reqwest::Client::builder()
        .tls_backend_preconfigured(tls(config.url.starts_with("https:"))?)
        .redirect(policy)
        .connect_timeout(CONNECT_TIMEOUT)
        .build()
        .map_err(|_| Fail::bare("The HTTP client could not start."))?;
    Ok(Net {
        client,
        redirected,
        applied,
        host,
    })
}

impl Net {
    fn redirect_target(&self) -> Option<String> {
        self.redirected.lock().ok().and_then(|slot| slot.clone())
    }

    fn redirect_fail(&self, cli: &str, target: &str) -> Fail {
        Fail::new(
            format!(
                "{} redirected to {target}; requests go only to {}{}, so the redirect was not followed.",
                self.host,
                self.host,
                if target.starts_with("http://") {
                    " over https"
                } else {
                    ""
                }
            ),
            format!("{cli} auth"),
        )
    }

    pub async fn diagnose(&self, config: &Config) -> Fail {
        let cli = &config.name;
        if let Some(target) = self.redirect_target() {
            return self.redirect_fail(cli, &target);
        }
        let mut headers: HeaderMap = self.applied.headers.clone();
        headers.insert(
            ACCEPT,
            HeaderValue::from_static("application/json, text/event-stream"),
        );
        headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
        let probe = self
            .client
            .post(&self.applied.url)
            .headers(headers)
            .body(r#"{"jsonrpc":"2.0","id":0,"method":"ping"}"#)
            .send()
            .await;
        let response = match probe {
            Ok(response) => response,
            Err(error) => {
                let reason = if error.is_timeout() {
                    "timed out"
                } else if error.is_connect() {
                    "could not connect"
                } else {
                    "the request failed"
                };
                return Fail::new(format!("{}: {reason}.", self.host), format!("{cli} auth"));
            }
        };
        if let Some(target) = self.redirect_target() {
            return self.redirect_fail(cli, &target);
        }
        let status = response.status().as_u16();
        match status {
            401 | 403 => {
                let names: Vec<&str> = config.auth.iter().map(crate::auth::Auth::env).collect();
                let formats: Vec<String> =
                    config.auth.iter().map(crate::auth::Auth::format).collect();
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
                    format!("{cli} auth"),
                )
            }
            300..=399 => Fail::new(
                format!(
                    "{} answered a redirect (HTTP {status}) that was not followed.",
                    self.host
                ),
                format!("{cli} auth"),
            ),
            _ => Fail::new(
                format!(
                    "{} did not complete the MCP exchange (HTTP {status}).",
                    self.host
                ),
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
