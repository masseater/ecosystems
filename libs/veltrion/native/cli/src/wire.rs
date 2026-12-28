use std::io::Read;
use std::time::{Duration, Instant};

use ureq::http::{HeaderMap, Method};
use url::Url;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Broken {
    Timeout,
    Connect,
    Request,
    Untrusting,
}

pub struct Request<'a> {
    pub method: Method,
    pub url: &'a Url,
    pub headers: &'a HeaderMap,
    pub body: &'a [u8],
    pub until: Option<Instant>,
}

pub trait Body: Read {
    fn settle(&mut self) {}
}

pub struct Reply {
    pub status: u16,
    pub headers: HeaderMap,
    pub body: Box<dyn Body>,
}

pub trait Wire {
    fn send(&mut self, request: &Request<'_>) -> Result<Reply, Broken>;
    fn wait(&mut self, delay: Duration);
}
