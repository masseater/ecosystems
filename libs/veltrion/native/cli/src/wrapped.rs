use std::io::{Read, Write};

use crate::auth;
use crate::embed::Config;
use crate::fail::Fail;
use crate::io::{Io, Lookup, say, written};
use crate::listings;
use crate::session::Session;
use crate::skills;
use crate::tools;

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

pub fn run(config: &Config, args: &[String], io: Io<'_>) -> Result<(), Fail> {
    let Io {
        out,
        input,
        env,
        wire,
    } = io;
    let answered = match args.split_first() {
        Some((command, rest)) if !matches!(command.as_str(), "--help" | "-h" | "help") => {
            if command == "auth" {
                show_auth(config, env, out)
            } else {
                Session::open(config, env, wire).and_then(|mut session| {
                    let result = dispatch(&config.name, &mut session, command, rest, input, out);
                    session.close();
                    result
                })
            }
        }
        _ => help(&config.name, out),
    };
    let flushed = written(out.flush());
    answered.and(flushed)
}

fn help(cli: &str, out: &mut dyn Write) -> Result<(), Fail> {
    say!(out, "{}", usage(cli));
    Ok(())
}

fn show_auth(config: &Config, env: &Lookup<'_>, out: &mut dyn Write) -> Result<(), Fail> {
    let host = config.host();
    if config.auth.is_empty() {
        say!(out, "This CLI sends no credentials.\nAllowed hosts: {host}");
        return Ok(());
    }
    let blocks: Vec<String> = auth::requirements(&config.auth, env)
        .iter()
        .map(|requirement| auth::describe(requirement, &host, true))
        .collect();
    say!(out, "{}", blocks.join("\n\n"));
    Ok(())
}

fn dispatch(
    cli: &str,
    session: &mut Session<'_>,
    command: &str,
    rest: &[String],
    input: &mut dyn Read,
    out: &mut dyn Write,
) -> Result<(), Fail> {
    let first = rest.first().map(String::as_str);
    let missing = |what: &str| Err(Fail::new(what, format!("{cli} tools")));
    match command {
        "tools" => tools::list(session, cli, first, out),
        "schema" if rest.is_empty() => missing("schema needs at least one tool name."),
        "schema" => tools::schema(session, cli, rest, out),
        "call" => match rest.split_first() {
            Some((tool, rest)) => call_or_schema(cli, session, tool, rest, input, out),
            None => missing("call needs a tool name."),
        },
        "skills" => skills::run(session, cli, rest, out),
        "resources" => listings::resources(session, cli, first, out),
        "prompts" => listings::prompts(session, cli, rest, out),
        tool => call_or_schema(cli, session, tool, rest, input, out),
    }
}

fn call_or_schema(
    cli: &str,
    session: &mut Session<'_>,
    tool: &str,
    rest: &[String],
    input: &mut dyn Read,
    out: &mut dyn Write,
) -> Result<(), Fail> {
    if rest.iter().any(|arg| arg == "--help" || arg == "-h") {
        tools::schema(session, cli, &[tool.to_owned()], out)
    } else {
        tools::call(session, cli, tool, rest, input, out)
    }
}
