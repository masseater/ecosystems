use std::sync::{Arc, Mutex};
use std::time::Duration;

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

pub fn connect(config: &Config, env: &Lookup<'_>) -> Result<Net, Fail> {
    let host = config.host();
    let applied = auth::apply(&config.auth, &config.url, &host, &config.name, env)?;
    let redirected: Redirected = Arc::new(Mutex::new(None));
    let seen = Arc::clone(&redirected);
    let allowed = host.clone();
    let policy = Policy::custom(move |attempt| {
        let target = attempt.url().host_str().unwrap_or_default().to_owned();
        if target != allowed {
            if let Ok(mut slot) = seen.lock() {
                *slot = Some(target);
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
                "{} redirected to {target}; requests go only to {}, so the redirect was not followed.",
                self.host, self.host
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
