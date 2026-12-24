use std::fmt::Write as _;
use std::fs::File;
use std::io::ErrorKind;
use std::path::{Component, Path, PathBuf};

use base64::Engine as _;
use rmcp::model::{
    CallToolRequestParams, GetPromptRequestParams, GetSkillRequestParams, JsonObject,
    ReadResourceRequestParams, Skill, SkillResources, Tool,
};
use serde_json::Value;

use crate::argument;
use crate::auth;
use crate::embed::Config;
use crate::fail::Fail;
use crate::io::Io;
use crate::session::{self, Session};
use crate::synced::Synced;

macro_rules! say {
    ($io:expr, $($arg:tt)*) => {
        written(writeln!($io.out, $($arg)*))?
    };
}

fn written(result: std::io::Result<()>) -> Result<(), Fail> {
    match result {
        Err(error) if error.kind() != ErrorKind::BrokenPipe => {
            Err(Fail::bare("Cannot write to stdout."))
        }
        _ => Ok(()),
    }
}

fn usage(cli: &str) -> String {
    format!(
        "Usage:
  {cli} tools [pattern]              List the tools, with the server's instructions
  {cli} schema <tool...>             Show the description and schemas of tools
  {cli} <tool> --help                Same as schema for one tool
  {cli} <tool> ['<json>']            Call a tool (also: call <tool> ['<json>'])
      --stdin                        Read the JSON arguments from stdin
      --<key> <value>                Set one argument
      --raw-field <field>            Put all of stdin, as text, into <field>
  {cli} skills [name] [path]         List skills, or print one file of a skill
  {cli} skills --sync <dir>          Write every skill into <dir>/<skill>/
  {cli} resources [uri]              List resources, or read one
  {cli} prompts [name] ['<json>']    List prompts, or expand one
  {cli} auth                         Show the credentials this CLI needs

Start with: {cli} tools"
    )
}

fn runtime() -> Result<tokio::runtime::Runtime, Fail> {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(|_| Fail::bare("Cannot start."))
}

pub fn run(config: &Config, args: &[String], io: &mut Io<'_>) -> Result<(), Fail> {
    answer(config, args, io)?;
    written(io.out.flush())
}

fn answer(config: &Config, args: &[String], io: &mut Io<'_>) -> Result<(), Fail> {
    let cli = config.name.as_str();
    let first = args.first().map(String::as_str);
    match first {
        None | Some("--help" | "-h" | "help") => {
            say!(io, "{}", usage(cli));
            Ok(())
        }
        Some("auth") => show_auth(config, io),
        Some(command) => {
            let rest = &args[1..];
            let command = command.to_owned();
            runtime()?.block_on(async move {
                let session = session::open(config, io.env).await?;
                let result = dispatch(config, &session, &command, rest, io).await;
                session.close().await;
                result
            })
        }
    }
}

async fn dispatch(
    config: &Config,
    session: &Session,
    command: &str,
    rest: &[String],
    io: &mut Io<'_>,
) -> Result<(), Fail> {
    match command {
        "tools" => tools(config, session, rest.first().map(String::as_str), io).await,
        "schema" => {
            if rest.is_empty() {
                return Err(Fail::new(
                    "schema needs at least one tool name.",
                    format!("{} tools", config.name),
                ));
            }
            schema(config, session, rest, io).await
        }
        "call" => {
            let Some((tool, rest)) = rest.split_first() else {
                return Err(Fail::new(
                    "call needs a tool name.",
                    format!("{} tools", config.name),
                ));
            };
            call_or_schema(config, session, tool, rest, io).await
        }
        "skills" => skills(config, session, rest, io).await,
        "resources" => resources(config, session, rest.first().map(String::as_str), io).await,
        "prompts" => prompts(config, session, rest, io).await,
        tool => call_or_schema(config, session, tool, rest, io).await,
    }
}

async fn call_or_schema(
    config: &Config,
    session: &Session,
    tool: &str,
    rest: &[String],
    io: &mut Io<'_>,
) -> Result<(), Fail> {
    if rest.iter().any(|arg| arg == "--help" || arg == "-h") {
        schema(config, session, &[tool.to_owned()], io).await
    } else {
        call(config, session, tool, rest, io).await
    }
}

fn show_auth(config: &Config, io: &mut Io<'_>) -> Result<(), Fail> {
    let host = config.host();
    if config.auth.is_empty() {
        say!(io, "This CLI sends no credentials.\nAllowed hosts: {host}");
        return Ok(());
    }
    let blocks: Vec<String> = auth::requirements(&config.auth, io.env)
        .iter()
        .map(|requirement| auth::describe(requirement, &host, true))
        .collect();
    say!(io, "{}", blocks.join("\n\n"));
    Ok(())
}

fn first_line(text: &str) -> &str {
    text.lines()
        .find(|line| !line.trim().is_empty())
        .unwrap_or("")
        .trim()
}

fn access(tool: &Tool) -> &'static str {
    let annotations = tool.annotations.as_ref();
    if annotations.and_then(|found| found.read_only_hint) == Some(true) {
        "ro"
    } else if annotations.and_then(|found| found.destructive_hint) == Some(false) {
        "rw"
    } else {
        "destructive"
    }
}

async fn all_tools(config: &Config, session: &Session) -> Result<Vec<Tool>, Fail> {
    if !session.has_tools() {
        return Ok(Vec::new());
    }
    match session.client.list_all_tools().await {
        Ok(found) => Ok(found),
        Err(error) => Err(session
            .failed(config, error, &format!("{} --help", config.name))
            .await),
    }
}

async fn tools(
    config: &Config,
    session: &Session,
    pattern: Option<&str>,
    io: &mut Io<'_>,
) -> Result<(), Fail> {
    let cli = &config.name;
    let filter = pattern
        .map(regex_lite::Regex::new)
        .transpose()
        .map_err(|_| {
            Fail::new(
                "The pattern is not a valid regular expression.",
                format!("{cli} tools"),
            )
        })?;
    let found = all_tools(config, session).await?;
    let mut out = String::new();
    if let Some(instructions) = session
        .info
        .instructions
        .as_deref()
        .filter(|text| !text.trim().is_empty())
    {
        out.push_str("Instructions:\n");
        out.push_str(instructions.trim());
        out.push_str("\n\n");
    }
    let extensions: Vec<&str> = [
        ("skills", session.has_skills()),
        ("resources", session.has_resources()),
        ("prompts", session.has_prompts()),
    ]
    .into_iter()
    .filter_map(|(name, present)| present.then_some(name))
    .collect();
    let available = if extensions.is_empty() {
        "none".to_owned()
    } else {
        extensions.join(", ")
    };
    let _ = write!(out, "Also available: {available}\n\n");
    let shown: Vec<&Tool> = found
        .iter()
        .filter(|tool| {
            filter
                .as_ref()
                .is_none_or(|regex| regex.is_match(&tool.name))
        })
        .collect();
    let width = shown.iter().map(|tool| tool.name.len()).max().unwrap_or(0);
    let _ = writeln!(out, "Tools ({}):", shown.len());
    for tool in &shown {
        let description = tool.description.as_deref().map_or("", first_line);
        let _ = writeln!(
            out,
            "  {:width$}  {:11}  {description}",
            tool.name,
            access(tool)
        );
    }
    let _ = write!(
        out,
        "\nNext: {cli} schema <tool>   or   {cli} <tool> '<json>'"
    );
    say!(io, "{out}");
    Ok(())
}

async fn schema(
    config: &Config,
    session: &Session,
    names: &[String],
    io: &mut Io<'_>,
) -> Result<(), Fail> {
    let cli = &config.name;
    let found = all_tools(config, session).await?;
    let mut shown = Vec::new();
    for name in names {
        let Some(tool) = found.iter().find(|tool| tool.name == name.as_str()) else {
            return Err(Fail::new(
                format!("No tool named `{name}`."),
                format!("{cli} tools"),
            ));
        };
        let mut entry = serde_json::Map::new();
        entry.insert("name".to_owned(), Value::String(tool.name.to_string()));
        if let Some(description) = &tool.description {
            entry.insert(
                "description".to_owned(),
                Value::String(description.to_string()),
            );
        }
        if let Some(annotations) = &tool.annotations {
            entry.insert(
                "annotations".to_owned(),
                serde_json::to_value(annotations).unwrap_or(Value::Null),
            );
        }
        entry.insert(
            "inputSchema".to_owned(),
            Value::Object((*tool.input_schema).clone()),
        );
        if let Some(output) = &tool.output_schema {
            entry.insert("outputSchema".to_owned(), Value::Object((**output).clone()));
        }
        shown.push(Value::Object(entry));
    }
    let value = if shown.len() == 1 {
        shown.remove(0)
    } else {
        Value::Array(shown)
    };
    say!(
        io,
        "{}",
        serde_json::to_string_pretty(&value).unwrap_or_default()
    );
    say!(io, "Next: {cli} {} '<json>'", names[0]);
    Ok(())
}

fn read_stdin(io: &mut Io<'_>) -> Result<String, Fail> {
    let mut text = String::new();
    io.input
        .read_to_string(&mut text)
        .map_err(|_| Fail::bare("Cannot read stdin as UTF-8 text."))?;
    Ok(text)
}

fn json_object(text: &str, cli: &str, tool: &str) -> Result<JsonObject, Fail> {
    match serde_json::from_str::<Value>(text) {
        Ok(Value::Object(object)) => Ok(object),
        _ => Err(Fail::new(
            "The arguments must be one JSON object.",
            format!("{cli} schema {tool}"),
        )),
    }
}

async fn arguments(
    config: &Config,
    session: &Session,
    tool: &str,
    rest: &[String],
    io: &mut Io<'_>,
) -> Result<JsonObject, Fail> {
    let cli = &config.name;
    let mut object = JsonObject::new();
    let mut flags: Vec<(String, String)> = Vec::new();
    let mut from_stdin = false;
    let mut raw_field: Option<String> = None;
    let mut iter = rest.iter();
    while let Some(arg) = iter.next() {
        if arg == "--stdin" {
            from_stdin = true;
        } else if arg == "--raw-field" {
            raw_field = Some(iter.next().cloned().ok_or_else(|| {
                Fail::new(
                    "--raw-field needs a field name.",
                    format!("{cli} schema {tool}"),
                )
            })?);
        } else if let Some(field) = arg.strip_prefix("--raw-field=") {
            raw_field = Some(field.to_owned());
        } else if let Some(flag) = arg.strip_prefix("--") {
            let (key, value) = if let Some((key, value)) = flag.split_once('=') {
                (key.to_owned(), value.to_owned())
            } else {
                let value = iter.next().cloned().ok_or_else(|| {
                    Fail::new(
                        format!("--{flag} needs a value."),
                        format!("{cli} schema {tool}"),
                    )
                })?;
                (flag.to_owned(), value)
            };
            flags.push((key, value));
        } else {
            object.extend(json_object(arg, cli, tool)?);
        }
    }
    if from_stdin && raw_field.is_some() {
        return Err(Fail::new(
            "Use either --stdin or --raw-field.",
            format!("{cli} schema {tool}"),
        ));
    }
    if from_stdin {
        object.extend(json_object(&read_stdin(io)?, cli, tool)?);
    }
    if let Some(field) = raw_field {
        object.insert(field, Value::String(read_stdin(io)?));
    }
    if !flags.is_empty() {
        let found = all_tools(config, session).await?;
        let described = found.iter().find(|candidate| candidate.name == tool);
        for (key, value) in flags {
            let typed = argument::typed(described, &key, value);
            object.insert(key, typed);
        }
    }
    Ok(object)
}

fn content_text(content: &Value) -> String {
    match content.get("type").and_then(Value::as_str) {
        Some("text") => content
            .get("text")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_owned(),
        Some("resource") => content
            .get("resource")
            .and_then(|resource| resource.get("text"))
            .and_then(Value::as_str)
            .map_or_else(|| content.to_string(), str::to_owned),
        Some(kind @ ("image" | "audio")) => {
            let mime = content
                .get("mimeType")
                .and_then(Value::as_str)
                .unwrap_or("unknown");
            format!("[{kind} {mime}]")
        }
        _ => content.to_string(),
    }
}

async fn call(
    config: &Config,
    session: &Session,
    tool: &str,
    rest: &[String],
    io: &mut Io<'_>,
) -> Result<(), Fail> {
    let cli = &config.name;
    let object = arguments(config, session, tool, rest, io).await?;
    let params = CallToolRequestParams::new(tool.to_owned()).with_arguments(object);
    let result = match session.client.call_tool(params).await {
        Ok(result) => result,
        Err(error) => {
            return Err(session
                .failed(config, error, &format!("{cli} schema {tool}"))
                .await);
        }
    };
    let contents: Vec<String> = result
        .content
        .iter()
        .map(|content| content_text(&serde_json::to_value(content).unwrap_or(Value::Null)))
        .collect();
    let mut text = contents.join("\n");
    if text.is_empty()
        && let Some(structured) = &result.structured_content
    {
        text = serde_json::to_string_pretty(structured).unwrap_or_default();
    }
    if result.is_error == Some(true) {
        return Err(Fail::new(
            if text.is_empty() {
                format!("{tool} failed.")
            } else {
                text
            },
            format!("{cli} schema {tool}"),
        ));
    }
    say!(io, "{text}");
    Ok(())
}

fn not_offered(config: &Config, what: &str) -> Fail {
    Fail::new(
        format!("This server offers no {what}."),
        format!("{} tools", config.name),
    )
}

fn skill_dir(skill: &Skill) -> String {
    skill
        .uri
        .strip_suffix("SKILL.md")
        .unwrap_or(&skill.uri)
        .to_owned()
}

async fn all_skills(config: &Config, session: &Session) -> Result<Vec<Skill>, Fail> {
    if !session.has_skills() {
        return Err(not_offered(
            config,
            "skills (io.modelcontextprotocol/skills)",
        ));
    }
    match session.client.list_all_skills().await {
        Ok(found) => Ok(found),
        Err(error) => Err(session
            .failed(config, error, &format!("{} tools", config.name))
            .await),
    }
}

async fn manifest(config: &Config, session: &Session, skill: &Skill) -> Result<Skill, Fail> {
    match session
        .client
        .get_skill(GetSkillRequestParams::new(skill.uri.clone()))
        .await
    {
        Ok(found) => Ok(found.skill),
        Err(error) => Err(session
            .failed(config, error, &format!("{} skills", config.name))
            .await),
    }
}

fn contents_bytes(value: &Value) -> Option<Vec<u8>> {
    if let Some(text) = value.get("text").and_then(Value::as_str) {
        return Some(text.as_bytes().to_vec());
    }
    let blob = value.get("blob").and_then(Value::as_str)?;
    base64::engine::general_purpose::STANDARD.decode(blob).ok()
}

async fn read_bytes(
    config: &Config,
    session: &Session,
    uri: &str,
    next: &str,
) -> Result<Vec<u8>, Fail> {
    let result = match session
        .client
        .read_resource(ReadResourceRequestParams::new(uri.to_owned()))
        .await
    {
        Ok(result) => result,
        Err(error) => return Err(session.failed(config, error, next).await),
    };
    let first = result
        .contents
        .first()
        .and_then(|contents| serde_json::to_value(contents).ok())
        .ok_or_else(|| Fail::new(format!("{uri} has no contents."), next.to_owned()))?;
    contents_bytes(&first)
        .ok_or_else(|| Fail::new(format!("{uri} has unreadable contents."), next.to_owned()))
}

async fn verified_files(
    config: &Config,
    session: &Session,
    skill: &Skill,
) -> Result<Option<Vec<(PathBuf, Vec<u8>)>>, Fail> {
    let cli = &config.name;
    let name = skill.name();
    let full = manifest(config, session, skill).await?;
    let SkillResources::Files(entries) = &full.resources else {
        return Ok(None);
    };
    let base = skill_dir(&full);
    let mut files = Vec::new();
    for entry in entries {
        let relative = entry.uri.strip_prefix(&base).ok_or_else(|| {
            Fail::new(
                format!("Skill {name} lists a file outside its directory."),
                format!("{cli} skills"),
            )
        })?;
        let path = safe_relative(relative).ok_or_else(|| {
            Fail::new(
                format!("Skill {name} lists an unsafe path."),
                format!("{cli} skills"),
            )
        })?;
        let bytes =
            read_bytes(config, session, &entry.uri, &format!("{cli} skills {name}")).await?;
        entry.verify(&bytes).map_err(|_| {
            Fail::new(
                format!(
                    "{} does not match its size and digest in skills/get.",
                    entry.uri
                ),
                format!("{cli} skills {name}"),
            )
        })?;
        files.push((path, bytes));
    }
    Ok(Some(files))
}

fn safe_relative(relative: &str) -> Option<PathBuf> {
    let decoded = percent_encoding::percent_decode_str(relative)
        .decode_utf8()
        .ok()?;
    let path = PathBuf::from(decoded.as_ref());
    let normal = path
        .components()
        .all(|component| matches!(component, Component::Normal(_)));
    (normal && !relative.is_empty()).then_some(path)
}

async fn skills(
    config: &Config,
    session: &Session,
    rest: &[String],
    io: &mut Io<'_>,
) -> Result<(), Fail> {
    let cli = &config.name;
    if rest.first().map(String::as_str) == Some("--sync") {
        let dir = rest
            .get(1)
            .ok_or_else(|| Fail::new("--sync needs a directory.", format!("{cli} skills")))?;
        return sync(config, session, Path::new(dir), io).await;
    }
    let found = all_skills(config, session).await?;
    match rest {
        [] => {
            for skill in &found {
                say!(
                    io,
                    "{}\n  {}",
                    skill.name(),
                    first_line(&skill.frontmatter.description)
                );
                let base = skill_dir(skill);
                if let SkillResources::Files(entries) = &skill.resources {
                    let files: Vec<&str> = entries
                        .iter()
                        .map(|entry| entry.uri.strip_prefix(&base).unwrap_or(&entry.uri))
                        .collect();
                    say!(io, "  files: {}", files.join(", "));
                }
            }
            say!(
                io,
                "\nNext: {cli} skills <name>   or   {cli} skills --sync <dir>"
            );
            Ok(())
        }
        [name, path @ ..] => {
            let wanted = path.first().map_or("SKILL.md", String::as_str);
            let skill = found
                .iter()
                .find(|skill| skill.name() == name.as_str())
                .ok_or_else(|| {
                    Fail::new(format!("No skill named `{name}`."), format!("{cli} skills"))
                })?;
            let full = manifest(config, session, skill).await?;
            let SkillResources::Files(entries) = &full.resources else {
                return Err(Fail::new(
                    format!("Skill {name} is dynamic and has no digests to check."),
                    format!("{cli} skills"),
                ));
            };
            let uri = format!("{}{wanted}", skill_dir(&full));
            let entry = entries
                .iter()
                .find(|entry| entry.uri == uri)
                .ok_or_else(|| {
                    Fail::new(
                        format!("Skill {name} has no file {wanted}."),
                        format!("{cli} skills"),
                    )
                })?;
            let bytes = read_bytes(config, session, &entry.uri, &format!("{cli} skills")).await?;
            entry.verify(&bytes).map_err(|_| {
                Fail::new(
                    format!("{uri} does not match its size and digest in skills/get."),
                    format!("{cli} skills {name}"),
                )
            })?;
            written(io.out.write_all(&bytes))
        }
    }
}

fn held(dir: &Path) -> Option<File> {
    let handle = File::open(dir).ok()?;
    handle.lock().ok()?;
    Some(handle)
}

fn write_failed(path: &Path) -> Fail {
    Fail::bare(format!("Cannot write {}.", path.display()))
}

fn directory_of(dir: &Path, name: &str) -> Option<PathBuf> {
    safe_relative(name)
        .filter(|path| path.components().count() == 1)
        .map(|path| dir.join(path))
}

fn replace(
    dir: &Path,
    name: &str,
    target: &Path,
    files: &[(PathBuf, Vec<u8>)],
) -> Result<(), Fail> {
    let staging = dir.join(format!(".{name}.partial"));
    let _ = std::fs::remove_dir_all(&staging);
    for (relative, bytes) in files {
        let path = staging.join(relative);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|_| write_failed(parent))?;
        }
        std::fs::write(&path, bytes).map_err(|_| write_failed(&path))?;
    }
    if target.exists() {
        std::fs::remove_dir_all(target).map_err(|_| write_failed(target))?;
    }
    std::fs::rename(&staging, target).map_err(|_| write_failed(target))
}

async fn sync(config: &Config, session: &Session, dir: &Path, io: &mut Io<'_>) -> Result<(), Fail> {
    let cli = &config.name;
    let found = all_skills(config, session).await?;
    std::fs::create_dir_all(dir).map_err(|_| write_failed(dir))?;
    let _held = held(dir);
    let record = dir.join(format!(".{cli}.synced"));
    let mut synced = Synced::open(&record).map_err(|_| write_failed(&record))?;
    let mut current = Vec::new();
    for skill in &found {
        let name = skill.name();
        let target = directory_of(dir, name).ok_or_else(|| {
            Fail::new(
                format!("Skill name `{name}` is not a safe directory name."),
                format!("{cli} skills"),
            )
        })?;
        let Some(files) = verified_files(config, session, skill).await? else {
            say!(
                io,
                "{name}: skipped, the server lists no files with digests for it"
            );
            continue;
        };
        synced.expect(name).map_err(|_| write_failed(&record))?;
        replace(dir, name, &target, &files)?;
        current.push(name.to_owned());
        say!(io, "{name}: {} files", files.len());
    }
    for name in synced.others(&current) {
        if let Some(target) = directory_of(dir, &name).filter(|target| target.is_dir()) {
            std::fs::remove_dir_all(&target).map_err(|_| write_failed(&target))?;
            say!(io, "{name}: removed, the server no longer offers it");
        }
    }
    synced.keep(&current).map_err(|_| write_failed(&record))?;
    say!(
        io,
        "Synced {} skills into {}.",
        current.len(),
        dir.display()
    );
    Ok(())
}

async fn resources(
    config: &Config,
    session: &Session,
    uri: Option<&str>,
    io: &mut Io<'_>,
) -> Result<(), Fail> {
    let cli = &config.name;
    if !session.has_resources() {
        return Err(not_offered(config, "resources"));
    }
    if let Some(uri) = uri {
        let bytes = read_bytes(config, session, uri, &format!("{cli} resources")).await?;
        return written(io.out.write_all(&bytes));
    }
    let listed = match session.client.list_all_resources().await {
        Ok(listed) => listed,
        Err(error) => return Err(session.failed(config, error, &format!("{cli} tools")).await),
    };
    let templates = match session.client.list_all_resource_templates().await {
        Ok(templates) => templates,
        Err(error) => return Err(session.failed(config, error, &format!("{cli} tools")).await),
    };
    say!(io, "Resources ({}):", listed.len());
    for resource in &listed {
        let value = serde_json::to_value(resource).unwrap_or(Value::Null);
        print_entry(&value, "uri", io)?;
    }
    say!(io, "Templates ({}):", templates.len());
    for template in &templates {
        let value = serde_json::to_value(template).unwrap_or(Value::Null);
        print_entry(&value, "uriTemplate", io)?;
    }
    say!(io, "\nNext: {cli} resources <uri>");
    Ok(())
}

fn print_entry(value: &Value, key: &str, io: &mut Io<'_>) -> Result<(), Fail> {
    let id = value.get(key).and_then(Value::as_str).unwrap_or_default();
    let description = value
        .get("description")
        .and_then(Value::as_str)
        .or_else(|| value.get("name").and_then(Value::as_str))
        .map_or("", first_line);
    say!(io, "  {id}  {description}");
    Ok(())
}

async fn prompts(
    config: &Config,
    session: &Session,
    rest: &[String],
    io: &mut Io<'_>,
) -> Result<(), Fail> {
    let cli = &config.name;
    if !session.has_prompts() {
        return Err(not_offered(config, "prompts"));
    }
    let Some(name) = rest.first() else {
        let listed = match session.client.list_all_prompts().await {
            Ok(listed) => listed,
            Err(error) => return Err(session.failed(config, error, &format!("{cli} tools")).await),
        };
        say!(io, "Prompts ({}):", listed.len());
        for prompt in &listed {
            let value = serde_json::to_value(prompt).unwrap_or(Value::Null);
            let arguments: Vec<&str> = value
                .get("arguments")
                .and_then(Value::as_array)
                .map_or_else(Vec::new, |list| {
                    list.iter()
                        .filter_map(|argument| argument.get("name").and_then(Value::as_str))
                        .collect()
                });
            let description = value
                .get("description")
                .and_then(Value::as_str)
                .map_or("", first_line);
            say!(
                io,
                "  {}({})  {description}",
                prompt.name,
                arguments.join(", ")
            );
        }
        say!(io, "\nNext: {cli} prompts <name> '<json>'");
        return Ok(());
    };
    let mut params = GetPromptRequestParams::new(name.clone());
    if let Some(json) = rest.get(1) {
        params = params.with_arguments(json_object(json, cli, name)?);
    }
    let result = match session.client.get_prompt(params).await {
        Ok(result) => result,
        Err(error) => {
            return Err(session
                .failed(config, error, &format!("{cli} prompts"))
                .await);
        }
    };
    for message in &result.messages {
        let value = serde_json::to_value(message).unwrap_or(Value::Null);
        let role = value
            .get("role")
            .and_then(Value::as_str)
            .unwrap_or("message");
        let text = value.get("content").map_or_else(String::new, content_text);
        say!(io, "[{role}]\n{text}\n");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_skill_paths_inside_the_directory() {
        assert_eq!(safe_relative("SKILL.md"), Some(PathBuf::from("SKILL.md")));
        assert_eq!(
            safe_relative("references/a.md"),
            Some(PathBuf::from("references/a.md"))
        );
        assert_eq!(safe_relative("../x"), None);
        assert_eq!(safe_relative("%2E%2E/x"), None);
        assert_eq!(safe_relative("/etc/passwd"), None);
        assert_eq!(safe_relative(""), None);
    }
}
