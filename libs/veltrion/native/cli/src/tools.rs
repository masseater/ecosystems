use std::collections::BTreeMap;
use std::io::{Read, Write};

use serde_json::{Map, Value};

use crate::argument;
use crate::content::Block;
use crate::fail::Fail;
use crate::io::say;
use crate::json::{Object, Text};
use crate::model::{Called, Hints, Page, Tool};
use crate::params;
use crate::refusal::{Fields, Refusal};
use crate::session::{Answer, Session};

const INPUT: &str = "inputSchema";

pub fn first_line(text: &str) -> &str {
    text.lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or_default()
}

fn access(hints: Option<&Hints<'_>>) -> &'static str {
    if hints.and_then(|hints| hints.read_only) == Some(true) {
        "ro"
    } else if hints.and_then(|hints| hints.destructive) == Some(false) {
        "rw"
    } else {
        "destructive"
    }
}

fn each_page(
    session: &mut Session<'_>,
    cli: &str,
    mut take: impl FnMut(&Answer, &[Tool<'_, Object>]) -> Result<(), Refusal>,
) -> Result<(), Fail> {
    if session.server.offers.tools.is_none() {
        return Ok(());
    }
    let modern = session.is_modern();
    let mut annotated = Vec::new();
    session.pages("tools/list", &format!("{cli} --help"), |answer| {
        let mut page: Page<'_, Tool<'_, Object>> = answer.read()?;
        if modern && answer.mentions(params::ANNOTATION) {
            let full: Page<'_, Tool<'_, Value>> = answer.read()?;
            let mut found = full
                .items
                .into_iter()
                .map(|tool| Some((params::annotated(&tool.input_schema)?, tool.name)));
            page.items.retain(|_| {
                found.next().flatten().is_some_and(|(params, name)| {
                    if !params.is_empty() {
                        annotated.push((name.into_owned(), params));
                    }
                    true
                })
            });
        }
        take(answer, &page.items)?;
        Ok(page.next.map(Text::into_owned))
    })?;
    session.annotate(annotated);
    Ok(())
}

struct Row {
    name: String,
    access: &'static str,
    line: String,
}

pub fn list(
    session: &mut Session<'_>,
    cli: &str,
    pattern: Option<&str>,
    out: &mut dyn Write,
) -> Result<(), Fail> {
    let filter = pattern
        .map(regex_lite::Regex::new)
        .transpose()
        .map_err(|_| {
            Fail::new(
                "The pattern is not a valid regular expression.",
                format!("{cli} tools"),
            )
        })?;
    let mut rows = Vec::new();
    each_page(session, cli, |_, tools| {
        let matching = tools.iter().filter(|tool| {
            filter
                .as_ref()
                .is_none_or(|filter| filter.is_match(tool.name.as_ref()))
        });
        rows.extend(matching.map(|tool| {
            let description = tool.description.as_ref().map_or("", AsRef::as_ref);
            Row {
                name: tool.name.as_ref().to_owned(),
                access: access(tool.annotations.as_ref()),
                line: first_line(description).to_owned(),
            }
        }));
        Ok(())
    })?;
    let server = &session.server;
    let instructions = server.instructions.trim();
    if !instructions.is_empty() {
        say!(out, "Instructions:\n{instructions}\n");
    }
    let offered: Vec<&str> = [
        ("skills", server.offers.skills().is_some()),
        ("resources", server.offers.resources.is_some()),
        ("prompts", server.offers.prompts.is_some()),
    ]
    .into_iter()
    .filter_map(|(name, present)| present.then_some(name))
    .collect();
    let available = if offered.is_empty() {
        "none".to_owned()
    } else {
        offered.join(", ")
    };
    say!(
        out,
        "Also available: {available}\n\nTools ({}):",
        rows.len()
    );
    let width = rows.iter().map(|row| row.name.len()).max().unwrap_or(0);
    for Row { name, access, line } in &rows {
        say!(out, "  {name:width$}  {access:11}  {line}");
    }
    say!(
        out,
        "\nNext: {cli} schema <tool>   or   {cli} <tool> '<json>'"
    );
    Ok(())
}

fn hints_of(hints: &Hints<'_>) -> Value {
    let mut shown = Map::new();
    for (name, hint) in [
        ("destructiveHint", hints.destructive),
        ("idempotentHint", hints.idempotent),
        ("openWorldHint", hints.open_world),
        ("readOnlyHint", hints.read_only),
    ] {
        if let Some(hint) = hint {
            shown.insert(name.to_owned(), hint.into());
        }
    }
    if let Some(title) = &hints.title {
        shown.insert("title".to_owned(), title.as_ref().into());
    }
    shown.into()
}

fn entry(tool: Tool<'_, Value>) -> Value {
    let mut shown = Map::new();
    shown.insert("name".to_owned(), tool.name.as_ref().into());
    if let Some(description) = &tool.description {
        shown.insert("description".to_owned(), description.as_ref().into());
    }
    if let Some(hints) = &tool.annotations {
        shown.insert("annotations".to_owned(), hints_of(hints));
    }
    shown.insert(INPUT.to_owned(), tool.input_schema);
    if let Some(output) = tool.output_schema {
        shown.insert("outputSchema".to_owned(), output);
    }
    shown.into()
}

fn entries(
    session: &mut Session<'_>,
    cli: &str,
    names: &[String],
) -> Result<BTreeMap<String, Value>, Fail> {
    let mut found = BTreeMap::new();
    each_page(session, cli, |answer, tools| {
        let listed: Vec<&str> = tools
            .iter()
            .map(|tool| tool.name.as_ref())
            .filter(|name| names.iter().any(|wanted| wanted == name) && !found.contains_key(*name))
            .collect();
        if listed.is_empty() {
            return Ok(());
        }
        let full: Page<'_, Tool<'_, Value>> = answer.read()?;
        for tool in full.items {
            let name = tool.name.as_ref();
            if listed.contains(&name) && !found.contains_key(name) {
                found.insert(name.to_owned(), entry(tool));
            }
        }
        Ok(())
    })?;
    Ok(found)
}

pub fn schema(
    session: &mut Session<'_>,
    cli: &str,
    names: &[String],
    out: &mut dyn Write,
) -> Result<(), Fail> {
    let found = entries(session, cli, names)?;
    let mut shown = names
        .iter()
        .map(|name| {
            found.get(name).cloned().ok_or_else(|| {
                Fail::new(format!("No tool named `{name}`."), format!("{cli} tools"))
            })
        })
        .collect::<Result<Vec<Value>, Fail>>()?;
    let value = if shown.len() == 1 {
        shown.remove(0)
    } else {
        shown.into()
    };
    say!(out, "{value:#}\nNext: {cli} {} '<json>'", names[0]);
    Ok(())
}

fn read_text(input: &mut dyn Read) -> Result<String, Fail> {
    let mut text = String::new();
    input
        .read_to_string(&mut text)
        .map_err(|_| Fail::bare("Cannot read stdin as UTF-8 text."))?;
    Ok(text)
}

pub fn json_object(text: &str, cli: &str, tool: &str) -> Result<Fields, Fail> {
    serde_json::from_str(text).map_err(|_| {
        Fail::new(
            "The arguments must be one JSON object.",
            format!("{cli} schema {tool}"),
        )
    })
}

#[derive(Default)]
struct Given {
    object: Fields,
    flags: Vec<(String, String)>,
    from_stdin: bool,
    raw_field: Option<String>,
}

fn given(cli: &str, tool: &str, rest: &[String]) -> Result<Given, Fail> {
    let next = format!("{cli} schema {tool}");
    let mut given = Given::default();
    let mut rest = rest.iter();
    while let Some(arg) = rest.next() {
        if arg == "--stdin" {
            given.from_stdin = true;
        } else if arg == "--raw-field" {
            let field = rest
                .next()
                .ok_or_else(|| Fail::new("--raw-field needs a field name.", &next))?;
            given.raw_field = Some(field.clone());
        } else if let Some(field) = arg.strip_prefix("--raw-field=") {
            given.raw_field = Some(field.to_owned());
        } else if let Some(flag) = arg.strip_prefix("--") {
            let (key, value) = match flag.split_once('=') {
                Some(pair) => pair,
                None => (
                    flag,
                    rest.next()
                        .ok_or_else(|| Fail::new(format!("--{flag} needs a value."), &next))?
                        .as_str(),
                ),
            };
            given.flags.push((key.to_owned(), value.to_owned()));
        } else {
            given.object.extend(json_object(arg, cli, tool)?);
        }
    }
    if given.from_stdin && given.raw_field.is_some() {
        return Err(Fail::new("Use either --stdin or --raw-field.", next));
    }
    Ok(given)
}

fn arguments(
    session: &mut Session<'_>,
    cli: &str,
    tool: &str,
    rest: &[String],
    input: &mut dyn Read,
) -> Result<Fields, Fail> {
    let Given {
        mut object,
        flags,
        from_stdin,
        raw_field,
    } = given(cli, tool, rest)?;
    if from_stdin {
        object.extend(json_object(&read_text(input)?, cli, tool)?);
    }
    if let Some(field) = raw_field {
        object.insert(field, read_text(input)?.into());
    }
    if !flags.is_empty() {
        let found = entries(session, cli, &[tool.to_owned()])?;
        let schema = found.get(tool).and_then(|entry| entry.get(INPUT));
        for (key, value) in flags {
            let typed = argument::typed(schema, &key, value);
            object.insert(key, typed);
        }
    }
    Ok(object)
}

struct Outcome {
    text: String,
    failed: bool,
}

fn outcome(called: Called<'_>) -> Result<Outcome, serde_json::Error> {
    let shown = called
        .content
        .into_iter()
        .flatten()
        .map(Block::shown)
        .collect::<Result<Vec<String>, _>>()?;
    let mut text = shown.join("\n");
    if text.is_empty()
        && let Some(structured) = called.structured_content
    {
        text = format!("{structured:#}");
    }
    Ok(Outcome {
        text,
        failed: called.is_error == Some(true),
    })
}

pub fn call(
    session: &mut Session<'_>,
    cli: &str,
    tool: &str,
    rest: &[String],
    input: &mut dyn Read,
    out: &mut dyn Write,
) -> Result<(), Fail> {
    let next = format!("{cli} schema {tool}");
    let object = arguments(session, cli, tool, rest, input)?;
    let fields = Fields::from_iter([
        ("name".to_owned(), tool.into()),
        ("arguments".to_owned(), object.into()),
    ]);
    let Outcome { text, failed } = session.asked("tools/call", fields, &next, |answer| {
        let called: Called<'_> = answer.read()?;
        let known = called.content.is_some()
            || called.structured_content.is_some()
            || called.is_error.is_some()
            || called.others.is_empty();
        let complete = called.kind.as_ref().is_none_or(|kind| kind.0 == "complete");
        if !known || !complete {
            return Err(Refusal::Lost);
        }
        outcome(called).map_err(|_| Refusal::Lost)
    })?;
    if !failed {
        say!(out, "{text}");
        return Ok(());
    }
    let message = if text.is_empty() {
        format!("{tool} failed.")
    } else {
        text
    };
    Err(Fail::new(message, next))
}
