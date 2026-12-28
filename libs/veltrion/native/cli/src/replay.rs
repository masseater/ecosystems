use std::collections::{BTreeMap, VecDeque};
use std::fmt::Write as _;
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};

use serde::Deserialize;

const RECORDED: &str = include_str!("replay.jsonl");
const WRAPPED: &str = "t-cli";

const ENV: [(&str, &str); 6] = [
    ("T_KEY", "k 1/2+%"),
    ("T_BEARER", "b.c="),
    ("T_SID", "s v"),
    ("T_OTHER", "o%2F"),
    ("T_QUERY", "q%2F+v"),
    ("T_BASIC", "dTpw"),
];

const AUTH: [&str; 10] = [
    "--auth-header",
    "X-Api-Key=T_KEY",
    "--auth-bearer",
    "T_BEARER",
    "--auth-cookie",
    "sid=T_SID",
    "--auth-cookie",
    "other=T_OTHER",
    "--auth-query",
    "api key=T_QUERY",
];

const COMPARED: [&str; 9] = [
    "accept",
    "content-type",
    "authorization",
    "cookie",
    "x-api-key",
    "mcp-protocol-version",
    "mcp-method",
    "mcp-name",
    "mcp-session-id",
];

#[derive(Clone, Deserialize)]
struct Answer {
    status: u16,
    headers: BTreeMap<String, String>,
    parts: Vec<String>,
}

#[derive(Clone, Deserialize)]
struct Exchange {
    method: String,
    url: String,
    headers: BTreeMap<String, String>,
    body: String,
    answer: Answer,
}

#[derive(Deserialize)]
struct Case {
    path: Option<String>,
    args: Vec<String>,
    env: Option<BTreeMap<String, String>>,
    stdin: Option<String>,
    code: i32,
    stdout: String,
    stderr: String,
    tree: Option<BTreeMap<String, String>>,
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

#[derive(Default)]
struct Script {
    expected: VecDeque<Exchange>,
    problems: Vec<String>,
}

struct Request {
    method: String,
    url: String,
    headers: BTreeMap<String, String>,
    body: String,
}

fn read_request(reader: &mut impl BufRead) -> Option<Request> {
    let mut first = String::new();
    if reader.read_line(&mut first).ok()? == 0 {
        return None;
    }
    let mut words = first.split_whitespace().map(str::to_owned);
    let (method, url) = (words.next()?, words.next()?);
    let mut headers = BTreeMap::new();
    loop {
        let mut line = String::new();
        reader.read_line(&mut line).ok()?;
        let Some((name, value)) = line.trim_end().split_once(':') else {
            break;
        };
        headers.insert(name.to_ascii_lowercase(), value.trim().to_owned());
    }
    let length = headers
        .get("content-length")
        .map_or(0, |length| length.parse().unwrap());
    let mut body = vec![0; length];
    reader.read_exact(&mut body).ok()?;
    Some(Request {
        method,
        url,
        headers,
        body: String::from_utf8(body).unwrap(),
    })
}

fn matched(script: &Mutex<Script>, request: &Request) -> Option<Answer> {
    let mut script = script.lock().unwrap();
    let opens_stream = request.method == "GET"
        && script
            .expected
            .front()
            .is_none_or(|next| next.method != "GET");
    if opens_stream {
        return None;
    }
    let sent = request
        .headers
        .iter()
        .filter(|(name, _)| COMPARED.contains(&name.as_str()))
        .map(|(name, value)| (name.clone(), value.clone()))
        .collect();
    let got = (&request.method, &request.url, &sent, &request.body);
    let Some(next) = script.expected.pop_front() else {
        script
            .problems
            .push(format!("one request too many: {got:?}"));
        return None;
    };
    let wanted = (&next.method, &next.url, &next.headers, &next.body);
    if got != wanted {
        script
            .problems
            .push(format!("sent {got:?} in place of {wanted:?}"));
    }
    Some(next.answer)
}

fn write_answer(socket: &mut TcpStream, answer: &Answer) -> std::io::Result<bool> {
    let mut head = format!("HTTP/1.1 {} Recorded\r\n", answer.status);
    for (name, value) in &answer.headers {
        write!(head, "{name}: {value}\r\n").unwrap();
    }
    if answer.headers.contains_key("content-length") {
        socket.write_all(format!("{head}\r\n{}", answer.parts.concat()).as_bytes())?;
        return Ok(false);
    }
    if answer.parts.len() < 2 {
        let body = answer.parts.concat();
        let length = body.len();
        let length = if answer.status == 204 {
            String::new()
        } else {
            format!("content-length: {length}\r\n")
        };
        socket.write_all(format!("{head}{length}\r\n{body}").as_bytes())?;
        return Ok(true);
    }
    socket.write_all(format!("{head}transfer-encoding: chunked\r\n\r\n").as_bytes())?;
    for part in &answer.parts {
        socket.write_all(format!("{:x}\r\n{part}\r\n", part.len()).as_bytes())?;
        socket.flush()?;
    }
    socket.write_all(b"0\r\n\r\n")?;
    Ok(true)
}

fn converse(mut socket: TcpStream, script: &Mutex<Script>) {
    socket.set_nodelay(true).unwrap();
    let mut reader = BufReader::new(socket.try_clone().unwrap());
    while let Some(request) = read_request(&mut reader) {
        let refused = Answer {
            status: 405,
            headers: BTreeMap::new(),
            parts: Vec::new(),
        };
        let answer = matched(script, &request).unwrap_or(refused);
        if !write_answer(&mut socket, &answer).is_ok_and(|open| open) {
            return;
        }
    }
}

fn serve(script: &Arc<Mutex<Script>>) -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let script = Arc::clone(script);
    std::thread::spawn(move || {
        for socket in listener.incoming() {
            let script = Arc::clone(&script);
            std::thread::spawn(move || converse(socket.unwrap(), &script));
        }
    });
    port
}

struct Ran {
    code: Option<i32>,
    stdout: String,
    stderr: String,
}

fn text_of(bytes: &[u8]) -> String {
    str::from_utf8(bytes).map_or_else(
        |_| bytes.iter().map(|byte| char::from(*byte)).collect(),
        ToOwned::to_owned,
    )
}

fn run(executable: &Path, case: &Case, directory: &Path) -> Ran {
    let env = case.env.clone().unwrap_or_else(|| {
        ENV.iter()
            .map(|(name, value)| ((*name).to_owned(), (*value).to_owned()))
            .collect()
    });
    let mut child = Command::new(executable)
        .args(&case.args)
        .env_clear()
        .envs(env)
        .current_dir(directory)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let given = match case.stdin.as_deref() {
        Some("\\xff") => vec![0xff],
        Some(text) => text.as_bytes().to_vec(),
        None => Vec::new(),
    };
    let mut stdin = child.stdin.take().unwrap();
    let _ = stdin.write_all(&given);
    drop(stdin);
    let output = child.wait_with_output().unwrap();
    Ran {
        code: output.status.code(),
        stdout: text_of(&output.stdout),
        stderr: text_of(&output.stderr),
    }
}

fn wrap(executable: &Path, port: u16, path: &str, directory: &Path) -> PathBuf {
    let out = directory.join(WRAPPED);
    if out.exists() {
        fs::remove_file(&out).unwrap();
    }
    let url = format!("http://127.0.0.1:{port}/{path}");
    let status = Command::new(executable)
        .args(["wrap", "--name", WRAPPED, "--url", &url])
        .args(AUTH)
        .arg("--out")
        .arg(&out)
        .stdout(Stdio::null())
        .status()
        .unwrap();
    assert!(status.success(), "{url}");
    out
}

fn files_in(directory: &Path) -> BTreeMap<String, String> {
    let mut found = BTreeMap::new();
    let mut waiting = vec![PathBuf::new()];
    while let Some(relative) = waiting.pop() {
        for entry in fs::read_dir(directory.join(&relative)).unwrap() {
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

#[test]
fn answers_every_recorded_case_the_same() {
    let file = if cfg!(target_os = "macos") {
        "veltrion.darwin-arm64"
    } else {
        "veltrion.linux-x64-gnu"
    };
    let executable = &Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join(file);
    let (exchanges, cases) = recorded();
    let script = Arc::new(Mutex::new(Script::default()));
    let port = serve(&script);
    let home = tempfile::tempdir().unwrap();
    let mut wrapped = (String::new(), executable.clone());
    let mut problems = Vec::new();
    for case in &cases {
        if let Some(path) = &case.path
            && wrapped.0 != *path
        {
            wrapped = (path.clone(), wrap(executable, port, path, home.path()));
        }
        let program = if case.path.is_some() {
            &wrapped.1
        } else {
            executable
        };
        let expected = case
            .exchanges
            .iter()
            .map(|index| exchanges[*index].clone())
            .collect();
        *script.lock().unwrap() = Script {
            expected,
            problems: Vec::new(),
        };
        let ran = run(program, case, home.path());
        let mut ended = script.lock().unwrap();
        let mut found = std::mem::take(&mut ended.problems);
        let unsent = ended.expected.len();
        drop(ended);
        if unsent > 0 {
            found.push(format!("{unsent} requests were never sent"));
        }
        if ran.code != Some(case.code) {
            found.push(format!("exited {:?}, not {}", ran.code, case.code));
        }
        if ran.stdout != case.stdout {
            found.push(format!("stdout {:?}, not {:?}", ran.stdout, case.stdout));
        }
        if ran.stderr != case.stderr {
            found.push(format!("stderr {:?}, not {:?}", ran.stderr, case.stderr));
        }
        let synced = home.path().join("synced");
        if let Some(tree) = &case.tree {
            let written = files_in(&synced);
            if written != *tree {
                found.push(format!("wrote {written:?}, not {tree:?}"));
            }
        }
        if synced.exists() {
            fs::remove_dir_all(&synced).unwrap();
        }
        if !found.is_empty() {
            problems.push(format!(
                "{:?} {:?}: {}",
                case.path,
                case.args,
                found.join("; ")
            ));
        }
    }
    assert!(
        problems.is_empty(),
        "{} of {} cases differ\n{}",
        problems.len(),
        cases.len(),
        problems.join("\n")
    );
}
