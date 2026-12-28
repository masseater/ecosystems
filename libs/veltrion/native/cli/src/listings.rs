use std::io::Write;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;

use crate::content::Role;
use crate::fail::Fail;
use crate::io::{say, written};
use crate::json::Text;
use crate::model::{Expanded, Page, Prompt, Read, Resource};
use crate::refusal::{Fields, Refusal};
use crate::session::Session;
use crate::tools::{first_line, json_object};

pub fn not_offered(cli: &str, what: &str) -> Fail {
    Fail::new(
        format!("This server offers no {what}."),
        format!("{cli} tools"),
    )
}

pub fn read_bytes(session: &mut Session<'_>, uri: &str, next: &str) -> Result<Vec<u8>, Fail> {
    let fields = Fields::from_iter([("uri".to_owned(), uri.into())]);
    session.asked("resources/read", fields, next, |answer| {
        let read: Read<'_> = answer.read()?;
        let sound = |contents: &crate::model::Contents<'_>| {
            contents.text.is_some() || contents.blob.is_some()
        };
        if !read.contents.iter().all(sound) {
            return Err(Refusal::Lost);
        }
        let Some(first) = read.contents.into_iter().next() else {
            return Ok(Err(Fail::new(format!("{uri} has no contents."), next)));
        };
        let bytes = match (first.text, first.blob) {
            (Some(text), _) => Some(text.into_owned().into_bytes()),
            (None, Some(blob)) => STANDARD.decode(blob.as_ref()).ok(),
            (None, None) => None,
        };
        Ok(bytes.ok_or_else(|| Fail::new(format!("{uri} has unreadable contents."), next)))
    })?
}

fn listed(
    session: &mut Session<'_>,
    cli: &str,
    method: &str,
) -> Result<Vec<(String, String)>, Fail> {
    let mut rows = Vec::new();
    session.pages(method, &format!("{cli} tools"), |answer| {
        let page: Page<'_, Resource<'_>> = answer.read()?;
        rows.extend(page.items.into_iter().map(|found| {
            let line = first_line(found.description.as_ref().unwrap_or(&found.name).as_ref());
            (found.uri.as_ref().to_owned(), line.to_owned())
        }));
        Ok(page.next.map(Text::into_owned))
    })?;
    Ok(rows)
}

pub fn resources(
    session: &mut Session<'_>,
    cli: &str,
    uri: Option<&str>,
    out: &mut dyn Write,
) -> Result<(), Fail> {
    if session.server.offers.resources.is_none() {
        return Err(not_offered(cli, "resources"));
    }
    if let Some(uri) = uri {
        let bytes = read_bytes(session, uri, &format!("{cli} resources"))?;
        return written(out.write_all(&bytes));
    }
    let found = [
        ("Resources", listed(session, cli, "resources/list")?),
        (
            "Templates",
            listed(session, cli, "resources/templates/list")?,
        ),
    ];
    for (heading, rows) in found {
        say!(out, "{heading} ({}):", rows.len());
        for (uri, line) in rows {
            say!(out, "  {uri}  {line}");
        }
    }
    say!(out, "\nNext: {cli} resources <uri>");
    Ok(())
}

fn list_prompts(session: &mut Session<'_>, cli: &str, out: &mut dyn Write) -> Result<(), Fail> {
    let mut rows = Vec::new();
    session.pages("prompts/list", &format!("{cli} tools"), |answer| {
        let page: Page<'_, Prompt<'_>> = answer.read()?;
        rows.extend(page.items.iter().map(|prompt| {
            let arguments: Vec<&str> = prompt
                .arguments
                .iter()
                .flatten()
                .map(|argument| argument.name.as_ref())
                .collect();
            let description = prompt.description.as_ref().map_or("", AsRef::as_ref);
            format!(
                "  {}({})  {}",
                prompt.name.as_ref(),
                arguments.join(", "),
                first_line(description)
            )
        }));
        Ok(page.next.map(Text::into_owned))
    })?;
    say!(out, "Prompts ({}):", rows.len());
    for row in rows {
        say!(out, "{row}");
    }
    say!(out, "\nNext: {cli} prompts <name> '<json>'");
    Ok(())
}

pub fn prompts(
    session: &mut Session<'_>,
    cli: &str,
    rest: &[String],
    out: &mut dyn Write,
) -> Result<(), Fail> {
    if session.server.offers.prompts.is_none() {
        return Err(not_offered(cli, "prompts"));
    }
    let Some(name) = rest.first() else {
        return list_prompts(session, cli, out);
    };
    let mut fields = Fields::from_iter([("name".to_owned(), name.as_str().into())]);
    if let Some(json) = rest.get(1) {
        fields.insert("arguments".to_owned(), json_object(json, cli, name)?.into());
    }
    let messages = session.asked("prompts/get", fields, &format!("{cli} prompts"), |answer| {
        let expanded: Expanded<'_> = answer.read()?;
        expanded
            .messages
            .into_iter()
            .map(|said| said.content.shown().map(|text| (said.role, text)))
            .collect::<Result<Vec<(Role, String)>, _>>()
            .map_err(|_| Refusal::Lost)
    })?;
    for (role, text) in messages {
        say!(out, "[{}]\n{text}\n", role.name());
    }
    Ok(())
}
