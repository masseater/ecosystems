use std::collections::BTreeMap;
use std::io::ErrorKind;
use std::time::{Duration, Instant};

use memchr::memmem;
use serde::Deserialize;
use serde_json::{Value, json};
use ureq::http::header::{ACCEPT, CONTENT_TYPE};
use ureq::http::{HeaderMap, HeaderName, HeaderValue, Method};

use crate::embed::Config;
use crate::events::Events;
use crate::fail::Fail;
use crate::io::Lookup;
use crate::json::Text;
use crate::model::{
    Capabilities, Discovered, Initialized, Message, Refused, Response, Sent, Wanted,
};
use crate::net::{Net, read_whole};
use crate::params::{self, Param};
use crate::refusal::{Fields, MODERN, Refusal, lists_modern};
use crate::requests;
use crate::wire::{Body, Reply, Wire};

const LEGACY: &str = "2025-11-25";
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(10);
const RETRY_DELAY: Duration = Duration::from_secs(1);
const MOST_PAGES: usize = 64;
const MOST_ROUNDS: usize = 10;
const UNSUPPORTED_VERSION: i32 = -32022;
const MISSING_CAPABILITY: i32 = -32021;
const HEADER_MISMATCH: i32 = -32020;

const PROTOCOL_VERSION: HeaderName = HeaderName::from_static("mcp-protocol-version");
const SESSION_ID: HeaderName = HeaderName::from_static("mcp-session-id");
const LAST_EVENT_ID: HeaderName = HeaderName::from_static("last-event-id");
const METHOD: HeaderName = HeaderName::from_static("mcp-method");
const NAME: HeaderName = HeaderName::from_static("mcp-name");

pub struct Answer {
    text: String,
    id: u64,
}

impl Answer {
    pub fn read<'a, R: Deserialize<'a>>(&'a self) -> Result<R, Refusal> {
        match serde_json::from_str::<Response<'_, R>>(&self.text) {
            Ok(response) if response.id.is(self.id) => Ok(response.result),
            _ => Err(refusal_in(&self.text, Some(self.id)).unwrap_or(Refusal::Lost)),
        }
    }

    pub fn mentions(&self, word: &str) -> bool {
        memmem::find(self.text.as_bytes(), word.as_bytes()).is_some()
    }

    fn wanted(&self) -> Option<Wanted> {
        self.mentions("input_required")
            .then(|| self.read::<Wanted>().ok())
            .flatten()
            .filter(|wanted| wanted.kind == "input_required")
    }
}

fn text_of(bytes: Vec<u8>) -> Option<String> {
    String::from_utf8(bytes).ok()
}

fn refusal_in(text: &str, id: Option<u64>) -> Option<Refusal> {
    let refused: Refused<'_> = serde_json::from_str(text).ok()?;
    let own = refused
        .id
        .is_none_or(|given| id.is_none_or(|id| given.is(id)));
    own.then(|| refused.error.into())
}

#[derive(Default)]
pub struct Server {
    pub offers: Capabilities,
    pub instructions: String,
}

impl Server {
    fn new(offers: Capabilities, instructions: Option<Text<'_>>) -> Self {
        Self {
            offers,
            instructions: instructions.map_or_default(Text::into_owned),
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Media {
    Json,
    Events,
    Other,
}

fn media_of(headers: &HeaderMap) -> Media {
    let kind = headers
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(';').next())
        .unwrap_or_default()
        .trim();
    if kind.eq_ignore_ascii_case("application/json") {
        Media::Json
    } else if kind.eq_ignore_ascii_case("text/event-stream") {
        Media::Events
    } else {
        Media::Other
    }
}

const fn succeeded(status: u16) -> bool {
    status / 100 == 2
}

enum Era {
    Modern(Server),
    Older,
    Fresh,
}

pub struct Session<'a> {
    config: &'a Config,
    net: Net<'a>,
    pub server: Server,
    version: String,
    id: Option<HeaderValue>,
    next_id: u64,
    progress: u64,
    greeting: (u64, String),
    annotated: BTreeMap<String, Vec<Param>>,
}

impl<'a> Session<'a> {
    pub fn open(
        config: &'a Config,
        env: &Lookup<'_>,
        wire: &'a mut dyn Wire,
    ) -> Result<Self, Fail> {
        let mut session = Self {
            config,
            net: Net::new(config, env, wire)?,
            server: Server::default(),
            version: String::new(),
            id: None,
            next_id: 0,
            progress: 0,
            greeting: (0, String::new()),
            annotated: BTreeMap::new(),
        };
        if let Ok(server) = session.greet() {
            session.server = server;
            Ok(session)
        } else {
            let reason = session.net.diagnose(config);
            session.close();
            Err(reason)
        }
    }

    pub fn close(mut self) {
        if let Some(id) = self.id.take() {
            let mut headers = self.net.headers();
            headers.insert(ACCEPT, HeaderValue::from_static("*/*"));
            self.mark(&mut headers);
            headers.insert(SESSION_ID, id);
            let until = Instant::now() + HANDSHAKE_TIMEOUT;
            let _ = self.net.send(Method::DELETE, headers, &[], Some(until));
        }
    }

    fn mark(&self, headers: &mut HeaderMap) {
        if let Ok(version) = HeaderValue::from_str(&self.version)
            && !self.version.is_empty()
        {
            headers.insert(PROTOCOL_VERSION, version);
        }
        if let Some(id) = &self.id {
            headers.insert(SESSION_ID, id.clone());
        }
    }

    fn headers(&self) -> HeaderMap {
        let mut headers = self.net.headers();
        headers.insert(
            ACCEPT,
            HeaderValue::from_static("text/event-stream, application/json"),
        );
        self.mark(&mut headers);
        headers
    }

    fn headers_for(&self, method: &str, params: &Fields) -> HeaderMap {
        let mut headers = self.headers();
        if self.version != MODERN {
            return headers;
        }
        let mut put = |name: HeaderName, value: &str| {
            if let Ok(value) = HeaderValue::from_str(value) {
                headers.insert(name, value);
            }
        };
        put(METHOD, method);
        let named = match method {
            "tools/call" | "prompts/get" => params.get("name"),
            "resources/read" => params.get("uri"),
            _ => None,
        };
        let Some(name) = named.and_then(Value::as_str) else {
            return headers;
        };
        put(NAME, &params::plain(name));
        if let (Some(annotated), Some(arguments)) = (
            self.annotated.get(name).filter(|_| method == "tools/call"),
            params.get("arguments").and_then(Value::as_object),
        ) {
            for (header, value) in params::headers(annotated, arguments) {
                if let Ok(header) = HeaderName::from_bytes(header.as_bytes()) {
                    put(header, &value);
                }
            }
        }
        headers
    }

    fn post(
        &mut self,
        mut headers: HeaderMap,
        body: &str,
        until: Option<Instant>,
    ) -> Result<Reply, Refusal> {
        headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
        Ok(self
            .net
            .send(Method::POST, headers, body.as_bytes(), until)?)
    }

    fn tell(&mut self, body: &str) -> Result<(), Refusal> {
        let reply = self.post(self.headers(), body, None)?;
        if succeeded(reply.status) {
            self.net.keep(reply.body);
            return Ok(());
        }
        match refused(reply, None) {
            Refusal::Rpc { .. } => Ok(()),
            refusal => Err(refusal),
        }
    }

    fn request(
        &mut self,
        method: &str,
        params: &Fields,
        until: Option<Instant>,
    ) -> Result<Answer, Refusal> {
        let id = self.next_id;
        self.next_id += 1;
        let body = serde_json::to_string(&Sent {
            jsonrpc: "2.0",
            id: Some(id),
            method,
            params: Some(params),
        })
        .map_err(|_| Refusal::Lost)?;
        let mut reply = self.post(self.headers_for(method, params), &body, until)?;
        if reply.status == 404 && self.id.is_some() {
            self.renew()?;
            reply = self.post(self.headers_for(method, params), &body, until)?;
        }
        if method == "initialize" {
            self.greeting = (id, body);
        }
        self.answer_in(reply, id)
    }

    fn renew(&mut self) -> Result<(), Refusal> {
        self.id = None;
        let version = std::mem::take(&mut self.version);
        let (id, body) = std::mem::take(&mut self.greeting);
        let reply = self.post(self.headers(), &body, None)?;
        self.answer_in(reply, id)?.read::<Initialized<'_>>()?;
        self.version = version;
        self.greeting = (id, body);
        self.tell(INITIALIZED)
    }

    fn answer_in(&mut self, mut reply: Reply, id: u64) -> Result<Answer, Refusal> {
        if !succeeded(reply.status) {
            return Err(refused(reply, Some(id)));
        }
        if let Some(given) = reply.headers.remove(SESSION_ID) {
            self.id = Some(given);
        }
        let text = match media_of(&reply.headers) {
            Media::Json => text_of(read_whole(&mut *reply.body)?),
            Media::Events => self.streamed(reply.body)?,
            Media::Other => None,
        };
        text.map(|text| Answer { text, id }).ok_or(Refusal::Lost)
    }

    fn streamed(&mut self, body: Box<dyn Body>) -> Result<Option<String>, Refusal> {
        let mut events = Events::new(body);
        let mut last = None;
        let mut retry = None;
        loop {
            let event = match events.next() {
                Ok(Some(event)) => event,
                Err(error) if error.kind() == ErrorKind::TimedOut => return Err(Refusal::Late),
                Err(error) if error.kind() == ErrorKind::FileTooLarge => {
                    return Err(Refusal::Lost);
                }
                Ok(None) | Err(_) => {
                    let from = last.as_ref().ok_or(Refusal::Lost)?;
                    events = Events::new(self.resumed(from, retry)?);
                    continue;
                }
            };
            last = event
                .id
                .map(|id| HeaderValue::from_str(&id).ok())
                .unwrap_or(last);
            retry = event.retry.or(retry);
            if !matches!(event.kind.as_str(), "" | "message") {
                continue;
            }
            let Some(text) = event.data.and_then(text_of) else {
                continue;
            };
            if self.is_answer(&text) {
                self.net.keep(events.into_source());
                return Ok(Some(text));
            }
        }
    }

    fn is_answer(&mut self, text: &str) -> bool {
        let Ok(message) = serde_json::from_str::<Message<'_>>(text) else {
            return false;
        };
        if let Some(method) = message.method {
            if let Some(id) = message.id {
                let answer = requests::answer(&id, method.as_ref(), message.params.as_ref());
                let _ = self.tell(&answer);
            }
            return false;
        }
        message.result.is_some() || message.error.is_some()
    }

    fn resumed(
        &mut self,
        from: &HeaderValue,
        retry: Option<Duration>,
    ) -> Result<Box<dyn Body>, Refusal> {
        let mut delay = retry.unwrap_or(RETRY_DELAY);
        let mut backoff = RETRY_DELAY;
        loop {
            self.net.wait(delay);
            let mut headers = self.headers();
            headers.insert(LAST_EVENT_ID, from.clone());
            if let Ok(reply) = self.net.send(Method::GET, headers, &[], None) {
                match reply.status {
                    401 | 403 | 405 => return Err(Refusal::Lost),
                    404 if self.id.is_some() => return Err(Refusal::Lost),
                    status if succeeded(status) && media_of(&reply.headers) != Media::Other => {
                        return Ok(reply.body);
                    }
                    _ => {}
                }
            }
            backoff = backoff.saturating_mul(2);
            delay = retry.unwrap_or_default().max(backoff);
        }
    }

    fn capabilities() -> Value {
        json!({ "extensions": { "io.modelcontextprotocol/skills": {} } })
    }

    fn client(&self) -> Value {
        json!({ "name": self.config.name, "version": env!("CARGO_PKG_VERSION") })
    }

    fn meta(&self) -> Fields {
        if self.version != MODERN {
            return Fields::new();
        }
        [
            ("clientCapabilities", Self::capabilities()),
            ("clientInfo", self.client()),
            ("protocolVersion", MODERN.into()),
        ]
        .map(|(name, value)| (format!("io.modelcontextprotocol/{name}"), value))
        .into_iter()
        .collect()
    }

    fn discover(&mut self) -> Result<Era, Refusal> {
        MODERN.clone_into(&mut self.version);
        let params = Fields::from_iter([("_meta".to_owned(), self.meta().into())]);
        let until = Instant::now() + HANDSHAKE_TIMEOUT;
        let answer = self.request("server/discover", &params, Some(until));
        let read = answer.and_then(|answer| {
            let found: Discovered<'_> = answer.read()?;
            Ok(if lists_modern(&found.supported_versions) {
                Era::Modern(Server::new(found.capabilities, found.instructions))
            } else {
                Era::Fresh
            })
        });
        match read {
            Err(Refusal::Late) => Ok(Era::Older),
            Err(Refusal::Rpc {
                code, takes_modern, ..
            }) if !takes_modern && code != MISSING_CAPABILITY && code != HEADER_MISMATCH => {
                Ok(if code == UNSUPPORTED_VERSION {
                    Era::Fresh
                } else {
                    Era::Older
                })
            }
            Err(Refusal::Status(status @ 400..=499)) if !matches!(status, 401 | 403 | 429) => {
                Ok(Era::Older)
            }
            other => other,
        }
    }

    fn initialize(&mut self) -> Result<Server, Refusal> {
        self.version.clear();
        let params = json!({
            "capabilities": Self::capabilities(),
            "clientInfo": self.client(),
            "protocolVersion": LEGACY,
        });
        let answer = self.request("initialize", params.as_object().ok_or(Refusal::Lost)?, None)?;
        let found: Initialized<'_> = answer.read()?;
        self.version = found.protocol_version.into_owned();
        self.tell(INITIALIZED)?;
        Ok(Server::new(found.capabilities, found.instructions))
    }

    fn greet(&mut self) -> Result<Server, Refusal> {
        match self.discover()? {
            Era::Modern(server) => Ok(server),
            Era::Older => self.initialize(),
            Era::Fresh => {
                self.next_id = 0;
                self.initialize()
            }
        }
    }

    fn ask(&mut self, method: &str, mut fields: Fields) -> Result<Answer, Refusal> {
        for round in 0..MOST_ROUNDS {
            let mut meta = self.meta();
            meta.insert("progressToken".to_owned(), self.progress.into());
            self.progress += 1;
            fields.insert("_meta".to_owned(), meta.into());
            let answer = self.request(method, &fields, None)?;
            let Some(wanted) = answer.wanted() else {
                return Ok(answer);
            };
            let delay = requests::fulfil(wanted, &mut fields, round)?;
            self.net.wait(delay);
        }
        Err(Refusal::Lost)
    }

    pub fn asked<T>(
        &mut self,
        method: &str,
        fields: Fields,
        next: &str,
        read: impl FnOnce(&Answer) -> Result<T, Refusal>,
    ) -> Result<T, Fail> {
        self.ask(method, fields)
            .and_then(|answer| read(&answer))
            .map_err(|refusal| self.failed(refusal, next))
    }

    pub fn pages(
        &mut self,
        method: &str,
        next: &str,
        mut read: impl FnMut(&Answer) -> Result<Option<String>, Refusal>,
    ) -> Result<(), Fail> {
        let mut fields = Fields::new();
        for _ in 0..MOST_PAGES {
            match self.asked(method, fields.clone(), next, &mut read)? {
                Some(cursor) => fields.insert("cursor".to_owned(), cursor.into()),
                None => return Ok(()),
            };
        }
        Err(self.failed(Refusal::Lost, next))
    }

    pub fn is_modern(&self) -> bool {
        self.version == MODERN
    }

    pub fn annotate(&mut self, annotated: Vec<(String, Vec<Param>)>) {
        self.annotated.extend(annotated);
    }

    fn failed(&mut self, refusal: Refusal, next: &str) -> Fail {
        match refusal {
            Refusal::Rpc { message, .. } => {
                Fail::new(format!("{}: {message}", self.config.name), next)
            }
            Refusal::Status(_) | Refusal::Late | Refusal::Lost => self.net.diagnose(self.config),
        }
    }
}

const INITIALIZED: &str = r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#;

fn refused(mut reply: Reply, id: Option<u64>) -> Refusal {
    let status = Refusal::Status(reply.status);
    if matches!(reply.status, 401 | 403 | 429) || media_of(&reply.headers) != Media::Json {
        return status;
    }
    match read_whole(&mut *reply.body) {
        Ok(bytes) => text_of(bytes)
            .and_then(|text| refusal_in(&text, id))
            .unwrap_or(status),
        Err(broken) => broken.into(),
    }
}
