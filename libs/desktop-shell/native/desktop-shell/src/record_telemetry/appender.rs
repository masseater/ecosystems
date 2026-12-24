use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::mpsc::Receiver;
use std::sync::{Arc, Mutex, PoisonError};

use super::forwarder::Forwarder;

const LIMIT: u64 = 64 * 1024 * 1024;
const NEWLINE: u8 = b'\n';

fn appended(path: &Path) -> io::Result<File> {
    OpenOptions::new().create(true).append(true).open(path)
}

#[derive(Debug)]
struct Record {
    file: File,
    current: PathBuf,
    previous: PathBuf,
}

impl Record {
    fn open(dir: &Path, signal: &str) -> io::Result<Self> {
        fs::create_dir_all(dir)?;
        let current = dir.join(format!("{signal}.jsonl"));
        Ok(Self {
            file: appended(&current)?,
            current,
            previous: dir.join(format!("{signal}.1.jsonl")),
        })
    }

    fn write(&mut self, lines: &[u8]) -> io::Result<()> {
        if self.file.metadata()?.len() > LIMIT {
            fs::rename(&self.current, &self.previous)?;
            self.file = appended(&self.current)?;
        }
        self.file.write_all(lines)
    }
}

#[derive(Debug)]
pub struct Appender {
    record: Arc<Mutex<Record>>,
    pending: Vec<u8>,
    forwarder: Option<Forwarder>,
}

impl Clone for Appender {
    fn clone(&self) -> Self {
        Self {
            record: Arc::clone(&self.record),
            pending: Vec::new(),
            forwarder: self.forwarder.clone(),
        }
    }
}

impl Appender {
    pub fn open(dir: &Path, signal: &str, forwarder: Option<Forwarder>) -> io::Result<Self> {
        Ok(Self {
            record: Arc::new(Mutex::new(Record::open(dir, signal)?)),
            pending: Vec::new(),
            forwarder,
        })
    }

    fn forward(&self, lines: &[u8]) {
        if let Some(forwarder) = &self.forwarder {
            lines
                .split(|byte| *byte == NEWLINE)
                .filter(|line| !line.is_empty())
                .for_each(|line| forwarder.send(line));
        }
    }

    fn append(&self, lines: &[u8]) -> io::Result<()> {
        self.forward(lines);
        self.record
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .write(lines)
    }

    pub fn line(&self, json: &serde_json::Value) -> io::Result<()> {
        let mut bytes = serde_json::to_vec(json)?;
        bytes.push(NEWLINE);
        self.append(&bytes)
    }

    pub fn send_pending(&self) -> Option<Receiver<()>> {
        self.forwarder.as_ref().map(Forwarder::send_pending)
    }
}

impl Write for Appender {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        self.pending.extend_from_slice(bytes);
        if let Some(end) = self.pending.iter().rposition(|byte| *byte == NEWLINE) {
            let complete: Vec<u8> = self.pending.drain(..=end).collect();
            self.append(&complete)?;
        }
        Ok(bytes.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        self.record
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .file
            .flush()
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::io::Write;

    use super::{Appender, LIMIT};

    #[test]
    fn keeps_lines_whole_when_two_writers_share_the_file() {
        let dir = tempfile::tempdir().unwrap();
        let mut spans = Appender::open(dir.path(), "traces", None).unwrap();
        let screen = spans.clone();
        spans.write_all(b"{\"resourceSpans\":").unwrap();
        screen
            .line(&serde_json::json!({ "resourceSpans": [] }))
            .unwrap();
        spans.write_all(b"[]}\n").unwrap();
        let written = fs::read_to_string(dir.path().join("traces.jsonl")).unwrap();
        assert_eq!(written, "{\"resourceSpans\":[]}\n{\"resourceSpans\":[]}\n");
    }

    #[test]
    fn starts_a_new_file_once_the_file_has_passed_the_limit() {
        let dir = tempfile::tempdir().unwrap();
        let mut spans = Appender::open(dir.path(), "traces", None).unwrap();
        let screen = spans.clone();
        let file = dir.path().join("traces.jsonl");
        let fill = || {
            fs::OpenOptions::new()
                .write(true)
                .open(&file)
                .unwrap()
                .set_len(LIMIT + 1)
                .unwrap();
        };
        fill();
        spans.write_all(b"{\"resourceSpans\":[1]}\n").unwrap();
        assert_eq!(
            fs::read_to_string(&file).unwrap(),
            "{\"resourceSpans\":[1]}\n"
        );
        fill();
        screen
            .line(&serde_json::json!({ "resourceSpans": [2] }))
            .unwrap();
        assert_eq!(
            fs::read_to_string(&file).unwrap(),
            "{\"resourceSpans\":[2]}\n"
        );
        assert_eq!(
            fs::metadata(dir.path().join("traces.1.jsonl"))
                .unwrap()
                .len(),
            LIMIT + 1
        );
    }
}
