use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::thread;
use std::time::{Duration, Instant};

const URL: &str = "TELEMETRY_URL";
const KEY: &str = "TELEMETRY_API_KEY";
const DEFAULT_URL: &str = "https://telemetry.masseater.dev";
const TIMEOUT: Duration = Duration::from_secs(10);
const INTERVAL: Duration = Duration::from_mins(1);
const FULL: usize = 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Destination {
    pub url: String,
    pub key: Option<String>,
}

fn filled(value: Option<String>) -> Option<String> {
    value
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
}

#[must_use]
pub fn destination_of(
    runtime: impl Fn(&str) -> Option<String>,
    built: (Option<&str>, Option<&str>),
) -> Option<Destination> {
    let url = filled(runtime(URL)).or_else(|| filled(built.0.map(str::to_owned)))?;
    let key = filled(runtime(KEY)).or_else(|| filled(built.1.map(str::to_owned)));
    Some(Destination {
        url: url.trim_end_matches('/').to_owned(),
        key,
    })
}

#[must_use]
pub fn configured() -> Option<Destination> {
    destination_of(
        |name| std::env::var(name).ok(),
        (
            option_env!("TELEMETRY_URL").or(Some(DEFAULT_URL)),
            option_env!("TELEMETRY_API_KEY"),
        ),
    )
}

#[derive(Debug)]
enum Message {
    Line(Vec<u8>),
    SendPending(Sender<()>),
}

#[derive(Debug, Clone)]
pub struct Forwarder {
    messages: Sender<Message>,
}

impl Forwarder {
    #[must_use]
    pub fn start(destination: Destination, signal: &str) -> Self {
        Self::every(destination, signal, INTERVAL)
    }

    fn every(destination: Destination, signal: &str, interval: Duration) -> Self {
        let (messages, received) = channel::<Message>();
        let endpoint = format!("{}/v1/{signal}", destination.url);
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .timeout_global(Some(TIMEOUT))
            .http_status_as_error(false)
            .build()
            .into();
        let post = move |body: &[u8]| {
            let mut request = agent
                .post(&endpoint)
                .header("content-type", "application/x-ndjson");
            if let Some(key) = &destination.key {
                request = request.header("authorization", &format!("Bearer {key}"));
            }
            let _ = request.send(body);
        };
        thread::spawn(move || {
            let mut pending = Vec::new();
            let mut due = Instant::now() + interval;
            loop {
                let wait = due.saturating_duration_since(Instant::now());
                let mut closed = false;
                let mut asked = None;
                match received.recv_timeout(wait) {
                    Ok(Message::Line(line)) => {
                        pending.extend_from_slice(&line);
                        pending.push(b'\n');
                    }
                    Ok(Message::SendPending(sent)) => asked = Some(sent),
                    Err(RecvTimeoutError::Timeout) => {}
                    Err(RecvTimeoutError::Disconnected) => closed = true,
                }
                let now = closed || asked.is_some();
                if !pending.is_empty() && (now || pending.len() >= FULL || Instant::now() >= due) {
                    post(&pending);
                    pending.clear();
                }
                if let Some(sent) = asked {
                    let _ = sent.send(());
                }
                if closed {
                    break;
                }
                if Instant::now() >= due {
                    due = Instant::now() + interval;
                }
            }
        });
        Self { messages }
    }

    pub fn send(&self, line: &[u8]) {
        let _ = self.messages.send(Message::Line(line.to_vec()));
    }

    #[must_use]
    pub fn send_pending(&self) -> Receiver<()> {
        let (sent, waiting) = channel();
        let _ = self.messages.send(Message::SendPending(sent));
        waiting
    }
}

#[cfg(test)]
mod tests {
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;
    use std::time::Duration;

    use super::{Destination, Forwarder, TIMEOUT, destination_of};

    fn started(interval: Duration) -> (TcpListener, Forwarder) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let key = Some("k".to_owned());
        let forwarder = Forwarder::every(Destination { url, key }, "logs", interval);
        (listener, forwarder)
    }

    fn posted(listener: &TcpListener) -> (Vec<String>, Vec<u8>) {
        let (stream, _) = listener.accept().unwrap();
        let mut reader = BufReader::new(stream.try_clone().unwrap());
        let mut head = Vec::new();
        let mut length = 0;
        loop {
            let mut line = String::new();
            reader.read_line(&mut line).unwrap();
            if line == "\r\n" {
                break;
            }
            if let Some(value) = line.to_lowercase().strip_prefix("content-length:") {
                length = value.trim().parse().unwrap();
            }
            head.push(line);
        }
        let mut body = vec![0; length];
        reader.read_exact(&mut body).unwrap();
        (&stream)
            .write_all(b"HTTP/1.1 200 OK\r\ncontent-length: 0\r\n\r\n")
            .unwrap();
        (head, body)
    }

    #[test]
    fn sends_what_is_pending_when_asked_before_the_interval_ends() {
        let (listener, forwarder) = started(Duration::from_hours(1));
        forwarder.send(b"{\"resourceLogs\":[]}");
        let sent = forwarder.send_pending();
        let (_, body) = posted(&listener);
        assert_eq!(body, b"{\"resourceLogs\":[]}\n");
        assert!(sent.recv_timeout(TIMEOUT).is_ok());
        assert!(forwarder.send_pending().recv_timeout(TIMEOUT).is_ok());
    }

    #[test]
    fn posts_the_lines_of_an_interval_together_with_the_key() {
        let (listener, forwarder) = started(Duration::from_millis(50));
        forwarder.send(b"{\"resourceLogs\":[]}");
        forwarder.send(b"{\"resourceLogs\":[1]}");
        let (head, body) = posted(&listener);
        assert_eq!(head[0], "POST /v1/logs HTTP/1.1\r\n");
        assert!(
            head.iter()
                .any(|line| line == "authorization: Bearer k\r\n")
        );
        assert_eq!(body, b"{\"resourceLogs\":[]}\n{\"resourceLogs\":[1]}\n");
    }

    #[test]
    fn prefers_the_runtime_settings_and_needs_a_url() {
        assert_eq!(destination_of(|_| None, (None, Some("k"))), None);
        assert_eq!(
            destination_of(|_| None, (Some("https://built.example/"), Some("k"))),
            Some(Destination {
                url: "https://built.example".to_owned(),
                key: Some("k".to_owned())
            })
        );
        assert_eq!(
            destination_of(
                |name| (name == "TELEMETRY_URL").then(|| "https://run.example".to_owned()),
                (Some("https://built.example"), Some(" "))
            ),
            Some(Destination {
                url: "https://run.example".to_owned(),
                key: None
            })
        );
    }
}
