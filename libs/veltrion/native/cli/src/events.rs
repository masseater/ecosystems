use std::io::{self, ErrorKind, Read};
use std::time::Duration;

use memchr::memchr2;

const LARGEST: usize = 16 * 1024 * 1024;
const CHUNK: usize = 64 * 1024;

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Event {
    pub id: Option<String>,
    pub retry: Option<Duration>,
    pub kind: String,
    pub data: Option<Vec<u8>>,
}

pub struct Events<R> {
    source: R,
    held: Vec<u8>,
    at: usize,
    seen: usize,
    after_return: bool,
}

impl<R: Read> Events<R> {
    pub const fn new(source: R) -> Self {
        Self {
            source,
            held: Vec::new(),
            at: 0,
            seen: 0,
            after_return: false,
        }
    }

    pub fn into_source(self) -> R {
        self.source
    }

    fn more(&mut self) -> io::Result<bool> {
        self.held.drain(..self.at);
        self.seen -= self.at;
        self.at = 0;
        if self.held.len() > LARGEST {
            return Err(ErrorKind::FileTooLarge.into());
        }
        let end = self.held.len();
        self.held.resize(end + CHUNK, 0);
        let count = self.source.read(&mut self.held[end..]);
        self.held
            .truncate(end + count.as_ref().map_or(0, |count| *count));
        Ok(count? > 0)
    }

    fn line(&mut self) -> io::Result<Option<(usize, usize)>> {
        loop {
            if self.after_return && self.held.get(self.at) == Some(&b'\n') {
                self.at += 1;
                self.after_return = false;
            }
            self.seen = self.seen.max(self.at);
            if let Some(found) = memchr2(b'\n', b'\r', &self.held[self.seen..]) {
                let (start, end) = (self.at, self.seen + found);
                self.after_return = self.held[end] == b'\r';
                self.at = end + 1;
                self.seen = self.at;
                return Ok(Some((start, end)));
            }
            self.after_return &= self.held.len() == self.at;
            self.seen = self.held.len();
            if !self.more()? {
                return Ok(None);
            }
        }
    }

    pub fn next(&mut self) -> io::Result<Option<Event>> {
        let mut event = Event::default();
        let mut started = false;
        while let Some((start, end)) = self.line()? {
            let line = &self.held[start..end];
            if line.is_empty() {
                if started {
                    return Ok(Some(event));
                }
                continue;
            }
            let colon = memchr::memchr(b':', line).unwrap_or(line.len());
            let (field, value) = line.split_at(colon);
            let value = value.strip_prefix(b":").unwrap_or(value);
            let value = value.strip_prefix(b" ").unwrap_or(value);
            started |= !field.is_empty();
            match field {
                b"data" => match &mut event.data {
                    Some(data) => {
                        data.push(b'\n');
                        data.extend_from_slice(value);
                    }
                    None => event.data = Some(value.to_vec()),
                },
                b"event" => event.kind = String::from_utf8_lossy(value).into_owned(),
                b"id" if !value.contains(&0) => {
                    event.id = Some(String::from_utf8_lossy(value).into_owned());
                }
                b"retry" => {
                    event.retry = str::from_utf8(value)
                        .ok()
                        .and_then(|text| text.parse().ok())
                        .map(Duration::from_millis);
                }
                _ => {}
            }
            if event.data.as_ref().is_some_and(|data| data.len() > LARGEST) {
                return Err(ErrorKind::FileTooLarge.into());
            }
        }
        Ok(None)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Slow<'a>(&'a [u8], usize);

    impl Read for Slow<'_> {
        fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
            let count = self.1.min(self.0.len());
            buffer[..count].copy_from_slice(&self.0[..count]);
            self.0 = &self.0[count..];
            Ok(count)
        }
    }

    fn all(text: &str, step: usize) -> Vec<Event> {
        let mut events = Events::new(Slow(text.as_bytes(), step));
        std::iter::from_fn(|| events.next().unwrap()).collect()
    }

    fn data(text: &str) -> Event {
        Event {
            data: Some(text.as_bytes().to_vec()),
            ..Event::default()
        }
    }

    #[test]
    fn reads_the_same_events_however_the_bytes_arrive() {
        let text = ": hi\n\nid: 5\nretry: 10\ndata: a\ndata:b\n\nevent: ping\ndata\n\ndata: cut";
        let wanted = vec![
            Event {
                id: Some("5".to_owned()),
                retry: Some(Duration::from_millis(10)),
                ..data("a\nb")
            },
            Event {
                kind: "ping".to_owned(),
                ..data("")
            },
        ];
        for ending in ["\n", "\r\n", "\r"] {
            let text = text.replace('\n', ending);
            for step in 1..=text.len() {
                assert_eq!(all(&text, step), wanted, "{ending:?} {step}");
            }
        }
    }
}
