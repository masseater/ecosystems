use std::collections::{BTreeMap, VecDeque};
use std::fs;
use std::io::{Error, ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::Deserialize;
use ureq::http::{HeaderMap, HeaderName, HeaderValue};
use url::Position;

use crate::auth::Auth;
use crate::embed::Config;
use crate::io::Io;
use crate::wire::{Body, Broken, Reply, Request, Wire};

const RECORDED: &str = include_str!("replay.jsonl");
const SYNCED: &str = "synced";

const ENV: [(&str, &str); 6] = [
    ("T_KEY", "k 1/2+%"),
    ("T_BEARER", "b.c="),
    ("T_SID", "s v"),
    ("T_OTHER", "o%2F"),
    ("T_QUERY", "q%2F+v"),
    ("T_BASIC", "dTpw"),
];

type Texts = BTreeMap<String, String>;

#[derive(Deserialize)]
struct Answer {
    status: u16,
    headers: Texts,
    parts: Vec<String>,
}

#[derive(Deserialize)]
struct Exchange {
    method: String,
    url: String,
    headers: Texts,
    body: String,
    answer: Answer,
}

#[derive(Deserialize)]
struct Case {
    path: Option<String>,
    args: Vec<String>,
    env: Option<Texts>,
    stdin: Option<String>,
    code: u8,
    stdout: String,
    stderr: String,
    tree: Option<Texts>,
    exchanges: Vec<usize>,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum Line {
    Case(Case),
    Exchange(Exchange),
}

fn recorded() -> (Vec<Exchange>, Vec<Case>) {
    let mut exchanges = Vec::new();
    let mut cases = Vec::new();
    for line in RECORDED.lines() {
        match serde_json::from_str(line).unwrap() {
            Line::Exchange(exchange) => exchanges.push(exchange),
            Line::Case(case) => cases.push(case),
        }
    }
    (exchanges, cases)
}

struct Recorded {
    parts: VecDeque<Vec<u8>>,
    cut: bool,
}

impl Read for Recorded {
    fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
        let Some(part) = self.parts.front_mut() else {
            return if self.cut {
                Err(Error::from(ErrorKind::UnexpectedEof))
            } else {
                Ok(0)
            };
        };
        let count = part.as_slice().read(buffer)?;
        part.drain(..count);
        if part.is_empty() {
            self.parts.pop_front();
        }
        Ok(count)
    }
}

impl Body for Recorded {}

fn reply(answer: &Answer) -> Reply {
    let headers: HeaderMap = answer
        .headers
        .iter()
        .map(|(name, value)| {
            let name = HeaderName::from_bytes(name.as_bytes()).unwrap();
            (name, HeaderValue::from_str(value).unwrap())
        })
        .collect();
    let whole: usize = answer.parts.iter().map(String::len).sum();
    let promised = answer
        .headers
        .get("content-length")
        .map(|length| length.parse().unwrap());
    Reply {
        status: answer.status,
        headers,
        body: Box::new(Recorded {
            parts: answer
                .parts
                .iter()
                .filter(|part| !part.is_empty())
                .map(|part| part.clone().into_bytes())
                .collect(),
            cut: promised.is_some_and(|promised: usize| promised > whole),
        }),
    }
}

struct Script<'a> {
    expected: VecDeque<&'a Exchange>,
    problems: Vec<String>,
}

impl Wire for Script<'_> {
    fn send(&mut self, request: &Request<'_>) -> Result<Reply, Broken> {
        let url = &request.url[Position::BeforePath..Position::AfterQuery];
        let headers: Texts = request
            .headers
            .iter()
            .map(|(name, value)| (name.to_string(), text_of(value.as_bytes())))
            .collect();
        let got = (
            request.method.as_str(),
            url,
            &headers,
            &*text_of(request.body),
        );
        let Some(next) = self.expected.pop_front() else {
            self.problems.push(format!("one request too many: {got:?}"));
            return Err(Broken::Request);
        };
        let wanted = (&*next.method, &*next.url, &next.headers, &*next.body);
        if got != wanted {
            self.problems
                .push(format!("sent {got:?} in place of {wanted:?}"));
        }
        Ok(reply(&next.answer))
    }

    fn wait(&mut self, _delay: Duration) {}
}

fn text_of(bytes: &[u8]) -> String {
    str::from_utf8(bytes).map_or_else(
        |_| bytes.iter().map(|byte| char::from(*byte)).collect(),
        ToOwned::to_owned,
    )
}

fn config(path: &str) -> Config {
    let owned = str::to_owned;
    let cookie = |name, env| Auth::Cookie {
        name: owned(name),
        env: owned(env),
    };
    Config {
        name: owned("t-cli"),
        url: format!("http://127.0.0.1:9/{path}"),
        auth: vec![
            Auth::Header {
                name: owned("X-Api-Key"),
                env: owned("T_KEY"),
            },
            Auth::Bearer {
                env: owned("T_BEARER"),
            },
            cookie("sid", "T_SID"),
            cookie("other", "T_OTHER"),
            Auth::Query {
                name: owned("api key"),
                env: owned("T_QUERY"),
            },
        ],
    }
}

struct Ran {
    code: u8,
    stdout: String,
    stderr: String,
}

fn run(case: &Case, wire: &mut Script<'_>, synced: &Path) -> Ran {
    let synced = synced.to_str().unwrap();
    let args: Vec<String> = case
        .args
        .iter()
        .map(|arg| {
            arg.strip_prefix(SYNCED)
                .map_or_else(|| arg.clone(), |inside| format!("{synced}{inside}"))
        })
        .collect();
    let env = |name: &str| {
        case.env.as_ref().map_or_else(
            || {
                ENV.iter()
                    .find(|(known, _)| *known == name)
                    .map(|(_, value)| (*value).to_owned())
            },
            |env| env.get(name).cloned(),
        )
    };
    let mut input = match case.stdin.as_deref() {
        Some("\\xff") => &[0xff],
        Some(text) => text.as_bytes(),
        None => &[],
    };
    let mut out = Vec::new();
    let ended = match &case.path {
        None => crate::run_plain(&args, &mut out),
        Some(path) => crate::wrapped::run(
            &config(path),
            &args,
            Io {
                out: &mut out,
                input: &mut input,
                env: &env,
                wire,
            },
        ),
    };
    let (code, stderr) =
        ended.map_or_else(|fail| (fail.code, fail.render()), |()| (0, String::new()));
    Ran {
        code,
        stdout: text_of(&out).replace(synced, SYNCED),
        stderr: stderr.replace(synced, SYNCED),
    }
}

fn files_in(directory: &Path) -> Texts {
    let mut found = BTreeMap::new();
    let mut waiting = vec![PathBuf::new()];
    while let Some(relative) = waiting.pop() {
        for entry in fs::read_dir(directory.join(&relative))
            .into_iter()
            .flatten()
        {
            let entry = entry.unwrap();
            let inside = relative.join(entry.file_name());
            if entry.file_type().unwrap().is_dir() {
                waiting.push(inside);
            } else {
                let text = fs::read_to_string(entry.path()).unwrap();
                let name = inside.to_str().unwrap().replace('\\', "/");
                found.insert(name, text);
            }
        }
    }
    found
}

fn problems_of(case: &Case, exchanges: &[Exchange]) -> Vec<String> {
    let home = tempfile::tempdir().unwrap();
    let synced = home.path().join(SYNCED);
    let mut script = Script {
        expected: case
            .exchanges
            .iter()
            .map(|index| &exchanges[*index])
            .collect(),
        problems: Vec::new(),
    };
    let ran = run(case, &mut script, &synced);
    let mut problems = script.problems;
    if !script.expected.is_empty() {
        problems.push(format!("{} requests never sent", script.expected.len()));
    }
    if ran.code != case.code {
        problems.push(format!("exited {}, not {}", ran.code, case.code));
    }
    for (name, got, wanted) in [
        ("stdout", &ran.stdout, &case.stdout),
        ("stderr", &ran.stderr, &case.stderr),
    ] {
        if got != wanted {
            problems.push(format!("{name} {got:?}, not {wanted:?}"));
        }
    }
    if let Some(tree) = &case.tree {
        let written = files_in(&synced);
        if written != *tree {
            problems.push(format!("wrote {written:?}, not {tree:?}"));
        }
    }
    problems
}

#[test]
fn answers_every_recorded_case_the_same() {
    let (exchanges, cases) = recorded();
    let differing: Vec<String> = cases
        .iter()
        .filter_map(|case| {
            let problems = problems_of(case, &exchanges);
            (!problems.is_empty())
                .then(|| format!("{:?} {:?}: {}", case.path, case.args, problems.join("; ")))
        })
        .collect();
    assert!(
        differing.is_empty(),
        "{} of {} cases differ\n{}",
        differing.len(),
        cases.len(),
        differing.join("\n")
    );
}
