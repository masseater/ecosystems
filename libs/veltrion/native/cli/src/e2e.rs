use std::borrow::Cow;
use std::future::ready;
use std::sync::{Arc, Mutex};

use axum::Router;
use axum::body::Body;
use axum::extract::{Request, State};
use axum::http::{StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::any;
use rmcp::model::{
    CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, GetSkillRequestParams,
    GetSkillResult, JsonObject, ListSkillsResult, ListToolsResult, PaginatedRequestParams,
    ProtocolVersion, ReadResourceRequestParams, ReadResourceResponse, ReadResourceResult,
    ResourceContents, ServerCapabilities, ServerConfig, Skill, SkillFrontmatter, SkillResource,
    SkillResources, Tool, ToolAnnotations,
};
use rmcp::service::RequestContext;
use rmcp::transport::streamable_http_server::session::local::LocalSessionManager;
use rmcp::transport::{StreamableHttpServerConfig, StreamableHttpService};
use rmcp::{ErrorData, RoleServer, ServerHandler};
use serde_json::json;

use crate::auth::Auth;
use crate::embed::Config;
use crate::http::Http;
use crate::io::Io;

const KEY: &str = "k 1/2+%";
const BEARER: &str = "b.c=";
const SID: &str = "s v";
const OTHER: &str = "o%2F";
const QUERY: &str = "q%2F+v";
const SKILL_MD: &str = "---\nname: demo\ndescription: A demo skill.\n---\n# Demo\n";
const NOTE: &str = "a note\n";

#[derive(Clone)]
struct Demo {
    legacy: bool,
    tamper: bool,
    offer: Offer,
}

#[derive(Clone, Copy, PartialEq)]
enum Offer {
    Demo,
    DynamicThenDemo,
    Nothing,
}

fn skill_files(tamper: bool) -> Vec<(String, String)> {
    vec![
        ("skill://demo/SKILL.md".to_owned(), SKILL_MD.to_owned()),
        (
            "skill://demo/references/note.md".to_owned(),
            if tamper {
                "changed\n".to_owned()
            } else {
                NOTE.to_owned()
            },
        ),
    ]
}

fn demo_skill() -> Skill {
    let resources = skill_files(false)
        .iter()
        .map(|(uri, text)| SkillResource::from_bytes(uri.clone(), text.as_bytes()))
        .collect();
    Skill::new(
        "skill://demo/SKILL.md",
        SkillFrontmatter::new("demo", "A demo skill."),
        SkillResources::Files(resources),
    )
}

fn dynamic_skill() -> Skill {
    Skill::new(
        "skill://live/SKILL.md",
        SkillFrontmatter::new("live", "A skill made on demand."),
        SkillResources::Dynamic,
    )
}

impl ServerHandler for Demo {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(
            ServerCapabilities::builder()
                .enable_tools()
                .enable_resources()
                .enable_skills()
                .build(),
        )
        .with_instructions("Use echo to repeat text.")
    }

    fn supported_protocol_versions(&self) -> Cow<'static, [ProtocolVersion]> {
        if self.legacy {
            Cow::Owned(vec![ProtocolVersion::V_2025_11_25])
        } else {
            Cow::Owned(vec![
                ProtocolVersion::V_2025_11_25,
                ProtocolVersion::V_2026_07_28,
            ])
        }
    }

    fn list_tools(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> impl Future<Output = Result<ListToolsResult, ErrorData>> + Send + '_ {
        let schema: JsonObject = serde_json::from_value(json!({
            "type": "object",
            "properties": { "text": { "type": "string" }, "times": { "type": "integer" } },
            "required": ["text"]
        }))
        .unwrap();
        let echo = Tool::new("echo", "Repeat text.\nMore detail.", Arc::new(schema))
            .annotate(ToolAnnotations::new().read_only(true));
        ready(Ok(ListToolsResult::with_all_items(vec![echo])))
    }

    fn call_tool(
        &self,
        request: CallToolRequestParams,
        _context: RequestContext<RoleServer>,
    ) -> impl Future<Output = Result<CallToolResponse, ErrorData>> + Send + '_ {
        let arguments = request.arguments.unwrap_or_default();
        let text = arguments
            .get("text")
            .and_then(|value| value.as_str())
            .unwrap_or_default();
        let times = arguments
            .get("times")
            .and_then(serde_json::Value::as_u64)
            .unwrap_or(1);
        let repeated = (0..times).map(|_| text).collect::<Vec<_>>().join(" ");
        ready(Ok(CallToolResult::success(vec![ContentBlock::text(
            repeated,
        )])
        .into()))
    }

    fn list_skills(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> impl Future<Output = Result<ListSkillsResult, ErrorData>> + Send + '_ {
        ready(Ok(ListSkillsResult::with_all_items(match self.offer {
            Offer::Demo => vec![demo_skill()],
            Offer::DynamicThenDemo => vec![dynamic_skill(), demo_skill()],
            Offer::Nothing => Vec::new(),
        })))
    }

    fn get_skill(
        &self,
        request: GetSkillRequestParams,
        _context: RequestContext<RoleServer>,
    ) -> impl Future<Output = Result<GetSkillResult, ErrorData>> + Send + '_ {
        ready(if request.uri == "skill://demo/SKILL.md" {
            Ok(GetSkillResult::new(demo_skill()))
        } else if request.uri == "skill://live/SKILL.md" {
            Ok(GetSkillResult::new(dynamic_skill()))
        } else {
            Err(ErrorData::invalid_params("no such skill", None))
        })
    }

    fn read_resource(
        &self,
        request: ReadResourceRequestParams,
        _context: RequestContext<RoleServer>,
    ) -> impl Future<Output = Result<ReadResourceResponse, ErrorData>> + Send + '_ {
        ready(
            skill_files(self.tamper)
                .into_iter()
                .find(|(uri, _)| *uri == request.uri)
                .map(|(uri, text)| {
                    ReadResourceResult::new(vec![ResourceContents::text(text, uri)]).into()
                })
                .ok_or_else(|| ErrorData::resource_not_found("no such resource", None)),
        )
    }
}

#[derive(Default)]
struct Seen {
    versions: Vec<String>,
    sessions: usize,
}

type Shared = Arc<Mutex<Seen>>;

async fn check_credentials(State(seen): State<Shared>, request: Request, next: Next) -> Response {
    let headers = request.headers();
    let text = |name: &str| {
        headers
            .get(name)
            .and_then(|value| value.to_str().ok())
            .unwrap_or_default()
            .to_owned()
    };
    {
        let mut seen = seen.lock().unwrap();
        let version = text("mcp-protocol-version");
        if !version.is_empty() {
            seen.versions.push(version);
        }
        if headers.contains_key("mcp-session-id") {
            seen.sessions += 1;
        }
    }
    let query = request.uri().query().unwrap_or_default().to_owned();
    let valid = text("x-api-key") == KEY
        && text("authorization") == format!("Bearer {BEARER}")
        && text("cookie") == format!("sid={SID}; other={OTHER}")
        && query == format!("api%20key={QUERY}");
    if valid {
        next.run(request).await
    } else {
        StatusCode::UNAUTHORIZED.into_response()
    }
}

struct Server {
    port: u16,
    seen: Shared,
}

fn serve(demo: Demo) -> Server {
    let seen: Shared = Arc::default();
    let shared = Arc::clone(&seen);
    let (sender, receiver) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let runtime = tokio::runtime::Runtime::new().unwrap();
        runtime.block_on(async move {
            let config = StreamableHttpServerConfig::default()
                .with_legacy_session_mode(demo.legacy)
                .with_json_response(!demo.legacy);
            let handler = demo.clone();
            let service = StreamableHttpService::new(
                move || Ok(handler.clone()),
                Arc::new(LocalSessionManager::default()),
                config,
            );
            let mcp = Router::new()
                .route_service("/mcp", service)
                .layer(middleware::from_fn_with_state(shared, check_credentials));
            let app = mcp
                .route(
                    "/away",
                    any(|| async {
                        Response::builder()
                            .status(StatusCode::FOUND)
                            .header(header::LOCATION, "http://elsewhere.invalid/mcp")
                            .body(Body::empty())
                            .unwrap()
                    }),
                )
                .route("/denied", any(|| async { StatusCode::FORBIDDEN }));
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            sender.send(listener.local_addr().unwrap().port()).unwrap();
            axum::serve(listener, app).await.unwrap();
        });
    });
    Server {
        port: receiver.recv().unwrap(),
        seen,
    }
}

const ALL_ENV: [(&str, &str); 5] = [
    ("T_KEY", KEY),
    ("T_BEARER", BEARER),
    ("T_SID", SID),
    ("T_OTHER", OTHER),
    ("T_QUERY", QUERY),
];

fn config(port: u16, path: &str) -> Config {
    let owned = |text: &str| text.to_owned();
    Config {
        name: owned("t-cli"),
        url: format!("http://127.0.0.1:{port}{path}"),
        auth: vec![
            Auth::Header {
                name: owned("X-Api-Key"),
                env: owned("T_KEY"),
            },
            Auth::Bearer {
                env: owned("T_BEARER"),
            },
            Auth::Cookie {
                name: owned("sid"),
                env: owned("T_SID"),
            },
            Auth::Cookie {
                name: owned("other"),
                env: owned("T_OTHER"),
            },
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

fn run_with(config: &Config, args: &[&str], stdin: Option<&str>, env: &[(&str, &str)]) -> Ran {
    let args: Vec<String> = args.iter().map(|arg| (*arg).to_owned()).collect();
    let mut out = Vec::new();
    let mut input = stdin.unwrap_or_default().as_bytes();
    let lookup = |name: &str| {
        env.iter()
            .find(|(key, _)| *key == name)
            .map(|(_, value)| (*value).to_owned())
    };
    let result = crate::wrapped::run(
        config,
        &args,
        Io {
            out: &mut out,
            input: &mut input,
            env: &lookup,
            wire: &mut Http::new(&lookup),
        },
    );
    let (code, stderr) = match result {
        Ok(()) => (0, String::new()),
        Err(fail) => (fail.code, fail.render()),
    };
    Ran {
        code,
        stdout: String::from_utf8_lossy(&out).into_owned(),
        stderr,
    }
}

fn run(config: &Config, args: &[&str], stdin: Option<&str>) -> Ran {
    run_with(config, args, stdin, &ALL_ENV)
}

fn stdout(ran: &Ran) -> String {
    ran.stdout.clone()
}

fn stderr(ran: &Ran) -> String {
    ran.stderr.clone()
}

fn exercise(demo: Demo) -> Shared {
    let server = serve(demo);
    let dir = tempfile::tempdir().unwrap();
    let cli = config(server.port, "/mcp");

    let help = run(&cli, &["--help"], None);
    assert_eq!(help.code, 0);
    let help_text = stdout(&help);
    assert!(!help_text.contains("veltrion"), "{help_text}");
    assert!(!help_text.contains("127.0.0.1"), "{help_text}");

    let tools = run(&cli, &["tools"], None);
    assert_eq!(tools.code, 0, "{}", stderr(&tools));
    let listed = stdout(&tools);
    assert!(listed.contains("Use echo to repeat text."), "{listed}");
    assert!(listed.contains("echo"), "{listed}");
    assert!(listed.contains("ro"), "{listed}");
    assert!(listed.contains("Repeat text."), "{listed}");
    assert!(!listed.contains("More detail."), "{listed}");
    assert!(listed.contains("skills, resources"), "{listed}");

    let schema = run(&cli, &["echo", "--help"], None);
    assert!(
        stdout(&schema).contains("\"inputSchema\""),
        "{}",
        stderr(&schema)
    );

    let called = run(&cli, &["echo", r#"{"text":"hi"}"#], None);
    assert_eq!(stdout(&called).trim(), "hi", "{}", stderr(&called));
    let flagged = run(
        &cli,
        &["call", "echo", "--text", "42", "--times", "2"],
        None,
    );
    assert_eq!(stdout(&flagged).trim(), "42 42", "{}", stderr(&flagged));
    let piped = run(&cli, &["echo", "--stdin"], Some(r#"{"text":"from stdin"}"#));
    assert_eq!(stdout(&piped).trim(), "from stdin", "{}", stderr(&piped));
    let raw = run(
        &cli,
        &["echo", "--raw-field", "text"],
        Some("raw \"text\"\n"),
    );
    assert_eq!(stdout(&raw), "raw \"text\"\n\n", "{}", stderr(&raw));

    let skills = run(&cli, &["skills"], None);
    assert!(stdout(&skills).contains("demo"), "{}", stderr(&skills));
    assert!(stdout(&skills).contains("references/note.md"));
    let skill = run(&cli, &["skills", "demo"], None);
    assert_eq!(stdout(&skill), SKILL_MD, "{}", stderr(&skill));
    let note = run(&cli, &["skills", "demo", "references/note.md"], None);
    assert_eq!(stdout(&note), NOTE, "{}", stderr(&note));

    let target = dir.path().join("skills");
    let synced = run(&cli, &["skills", "--sync", target.to_str().unwrap()], None);
    assert_eq!(synced.code, 0, "{}", stderr(&synced));
    assert_eq!(
        std::fs::read_to_string(target.join("demo/SKILL.md")).unwrap(),
        SKILL_MD
    );
    assert_eq!(
        std::fs::read_to_string(target.join("demo/references/note.md")).unwrap(),
        NOTE
    );
    server.seen
}

#[test]
fn speaks_the_2026_07_28_protocol() {
    let seen = exercise(Demo {
        legacy: false,
        tamper: false,
        offer: Offer::Demo,
    });
    let seen = seen.lock().unwrap();
    assert!(seen.versions.iter().all(|version| version == "2026-07-28"));
    assert_ne!(seen.versions.len(), 0);
    assert_eq!(seen.sessions, 0);
}

#[test]
fn falls_back_to_initialize_on_a_2025_11_25_server() {
    let seen = exercise(Demo {
        legacy: true,
        tamper: false,
        offer: Offer::Demo,
    });
    let seen = seen.lock().unwrap();
    assert!(seen.versions.iter().any(|version| version == "2025-11-25"));
    assert!(seen.sessions > 0);
}

#[test]
fn refuses_skill_files_that_do_not_match_the_manifest() {
    let server = serve(Demo {
        legacy: false,
        tamper: true,
        offer: Offer::Demo,
    });
    let dir = tempfile::tempdir().unwrap();
    let cli = config(server.port, "/mcp");
    let note = run(&cli, &["skills", "demo", "references/note.md"], None);
    assert_eq!(note.code, 1);
    assert_eq!(stdout(&note), "");
    assert!(stderr(&note).contains("digest"), "{}", stderr(&note));
    let target = dir.path().join("skills");
    let synced = run(&cli, &["skills", "--sync", target.to_str().unwrap()], None);
    assert_eq!(synced.code, 1);
    assert!(!target.join("demo").exists());
}

#[test]
fn stops_with_exit_2_when_a_variable_is_missing() {
    let cli = config(9, "/mcp");
    let only_key = [("T_KEY", KEY)];
    let output = run_with(&cli, &["tools"], None, &only_key);
    assert_eq!(output.code, 2);
    let text = stderr(&output);
    assert!(text.contains("Placeholder env var: T_BEARER"), "{text}");
    assert!(text.contains("Allowed hosts: 127.0.0.1"), "{text}");
    assert!(text.contains("Auth format: Bearer"), "{text}");
    assert!(!text.contains("T_KEY"), "{text}");
    let auth = run_with(&cli, &["auth"], None, &only_key);
    let shown = stdout(&auth);
    assert!(shown.contains("T_KEY (present)"), "{shown}");
    assert!(shown.contains("T_BEARER (missing)"), "{shown}");
    assert!(!shown.contains(KEY), "{shown}");
}

#[test]
fn reports_refused_credentials_without_their_values() {
    let server = serve(Demo {
        legacy: false,
        tamper: false,
        offer: Offer::Demo,
    });
    let cli = config(server.port, "/denied");
    let output = run(&cli, &["tools"], None);
    assert_eq!(output.code, 1);
    let text = stderr(&output);
    assert!(text.contains("HTTP 403"), "{text}");
    assert!(text.contains("T_KEY"), "{text}");
    for secret in [KEY, BEARER, SID, QUERY] {
        assert!(!text.contains(secret), "{text}");
    }
    assert!(text.lines().count() <= 2, "{text}");
}

#[test]
fn stops_at_a_redirect_to_another_host() {
    let server = serve(Demo {
        legacy: false,
        tamper: false,
        offer: Offer::Demo,
    });
    let cli = config(server.port, "/away");
    let output = run(&cli, &["tools"], None);
    assert_eq!(output.code, 1);
    let text = stderr(&output);
    assert!(text.contains("elsewhere.invalid"), "{text}");
    assert!(!text.contains(QUERY), "{text}");
}

#[test]
fn shows_the_schema_or_reads_stdin_in_every_spelling_of_a_flag() {
    let server = serve(Demo {
        legacy: false,
        tamper: false,
        offer: Offer::Demo,
    });
    let cli = config(server.port, "/mcp");
    for args in [
        ["call", "echo", "--help"].as_slice(),
        ["call", "echo", "-h"].as_slice(),
        ["echo", "--help"].as_slice(),
    ] {
        let schema = run(&cli, args, None);
        assert!(
            stdout(&schema).contains("\"inputSchema\""),
            "{args:?}: {}",
            stderr(&schema)
        );
    }
    for args in [
        ["echo", "--raw-field", "text"].as_slice(),
        ["echo", "--raw-field=text"].as_slice(),
    ] {
        let raw = run(&cli, args, Some("from stdin"));
        assert_eq!(stdout(&raw), "from stdin\n", "{args:?}: {}", stderr(&raw));
    }
}

struct Failing(std::io::ErrorKind);

impl std::io::Write for Failing {
    fn write(&mut self, _bytes: &[u8]) -> std::io::Result<usize> {
        Err(self.0.into())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Err(self.0.into())
    }
}

#[test]
fn fails_when_the_result_cannot_be_written() {
    let server = serve(Demo {
        legacy: false,
        tamper: false,
        offer: Offer::Demo,
    });
    let cli = config(server.port, "/mcp");
    let lookup = |name: &str| {
        ALL_ENV
            .iter()
            .find(|(key, _)| *key == name)
            .map(|(_, value)| (*value).to_owned())
    };
    for args in [
        ["echo", r#"{"text":"hi"}"#].as_slice(),
        ["tools"].as_slice(),
        ["skills", "demo"].as_slice(),
        ["auth"].as_slice(),
    ] {
        let args: Vec<String> = args.iter().map(|arg| (*arg).to_owned()).collect();
        let write_to = |kind| {
            crate::wrapped::run(
                &cli,
                &args,
                Io {
                    out: &mut Failing(kind),
                    input: &mut std::io::empty(),
                    env: &lookup,
                    wire: &mut Http::new(&lookup),
                },
            )
        };
        assert!(
            write_to(std::io::ErrorKind::StorageFull).is_err(),
            "{args:?}"
        );
        assert!(write_to(std::io::ErrorKind::BrokenPipe).is_ok(), "{args:?}");
    }
}

#[test]
fn syncs_one_directory_from_several_runs_at_once() {
    let server = serve(Demo {
        legacy: false,
        tamper: false,
        offer: Offer::Demo,
    });
    let dir = tempfile::tempdir().unwrap();
    let port = server.port;
    let target = dir.path().join("skills");
    #[expect(
        clippy::needless_collect,
        reason = "collecting starts every thread before the first join"
    )]
    let runs: Vec<_> = (0..8)
        .map(|_| {
            let target = target.clone();
            std::thread::spawn(move || {
                let cli = config(port, "/mcp");
                (0..5)
                    .map(|_| run(&cli, &["skills", "--sync", target.to_str().unwrap()], None))
                    .filter(|synced| synced.code != 0)
                    .map(|synced| synced.stderr)
                    .collect::<Vec<_>>()
            })
        })
        .collect();
    let failures: Vec<String> = runs
        .into_iter()
        .flat_map(|handle| handle.join().unwrap())
        .collect();
    assert!(
        failures.is_empty(),
        "{} of 40: {failures:?}",
        failures.len()
    );
    assert_eq!(
        std::fs::read_to_string(target.join("demo/references/note.md")).unwrap(),
        NOTE
    );
    assert_eq!(names_in(&target), [".t-cli.synced", "demo"]);
}

fn names_in(dir: &std::path::Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(dir)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    names
}

#[test]
fn syncs_past_a_dynamic_skill_and_removes_only_what_it_wrote() {
    let dir = tempfile::tempdir().unwrap();
    let sync_with = |offer| {
        let server = serve(Demo {
            legacy: false,
            tamper: false,
            offer,
        });
        let cli = config(server.port, "/mcp");
        run(
            &cli,
            &["skills", "--sync", dir.path().to_str().unwrap()],
            None,
        )
    };
    std::fs::create_dir(dir.path().join("own")).unwrap();

    let first = sync_with(Offer::DynamicThenDemo);
    assert_eq!(first.code, 0, "{}", stderr(&first));
    assert!(
        stdout(&first).contains("live: skipped"),
        "{}",
        stdout(&first)
    );
    assert_eq!(names_in(dir.path()), [".t-cli.synced", "demo", "own"]);

    let second = sync_with(Offer::Nothing);
    assert_eq!(second.code, 0, "{}", stderr(&second));
    assert!(
        stdout(&second).contains("demo: removed"),
        "{}",
        stdout(&second)
    );
    assert_eq!(names_in(dir.path()), [".t-cli.synced", "own"]);
}
