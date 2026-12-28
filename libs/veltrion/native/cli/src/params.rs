use std::collections::BTreeSet;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Map, Value};

pub const ANNOTATION: &str = "x-mcp-header";

#[derive(Debug, PartialEq, Eq)]
pub struct Param {
    path: Vec<String>,
    header: String,
}

const fn is_token(byte: u8) -> bool {
    byte.is_ascii_alphanumeric()
        || matches!(
            byte,
            b'!' | b'#'
                | b'$'
                | b'%'
                | b'&'
                | b'\''
                | b'*'
                | b'+'
                | b'-'
                | b'.'
                | b'^'
                | b'_'
                | b'`'
                | b'|'
                | b'~'
        )
}

fn strays(schema: &Value, reachable: bool) -> bool {
    let within = |found: &Value, reachable| {
        found
            .as_object()
            .is_some_and(|named| named.values().any(|schema| strays(schema, reachable)))
    };
    match schema {
        Value::Object(fields) => fields.iter().any(|(key, value)| match key.as_str() {
            ANNOTATION => !reachable,
            "properties" => within(value, reachable),
            "$defs" | "definitions" | "dependencies" | "dependentSchemas" | "patternProperties" => {
                within(value, false)
            }
            "default" | "const" | "enum" | "examples" | "dependentRequired" => false,
            _ => strays(value, false),
        }),
        Value::Array(items) => items.iter().any(|item| strays(item, false)),
        _ => false,
    }
}

fn collect(schema: &Value, path: &mut Vec<String>, found: &mut Vec<Param>) -> Option<()> {
    for (name, property) in schema
        .get("properties")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        path.push(name.clone());
        if let Some(header) = property.get(ANNOTATION) {
            let header = header.as_str()?;
            let kind = property.get("type").and_then(Value::as_str);
            if header.is_empty()
                || !header.bytes().all(is_token)
                || !matches!(kind, Some("string" | "integer" | "boolean"))
            {
                return None;
            }
            found.push(Param {
                path: path.clone(),
                header: header.to_owned(),
            });
        }
        collect(property, path, found)?;
        path.pop();
    }
    Some(())
}

pub fn annotated(schema: &Value) -> Option<Vec<Param>> {
    if schema.get(ANNOTATION).is_some() || strays(schema, true) {
        return None;
    }
    let mut found = Vec::new();
    collect(schema, &mut Vec::new(), &mut found)?;
    let unique: BTreeSet<String> = found
        .iter()
        .map(|param| param.header.to_ascii_lowercase())
        .collect();
    (unique.len() == found.len()).then_some(found)
}

pub fn plain(value: &str) -> String {
    let blank = |byte: Option<&u8>| matches!(byte, Some(b' ' | b'\t'));
    let bytes = value.as_bytes();
    let odd = blank(bytes.first())
        || blank(bytes.last())
        || bytes.iter().any(|byte| !(b' '..=b'~').contains(byte))
        || (value.starts_with("=?base64?") && value.ends_with("?="));
    if odd {
        format!("=?base64?{}?=", STANDARD.encode(value))
    } else {
        value.to_owned()
    }
}

pub fn headers<'a>(
    params: &'a [Param],
    arguments: &'a Map<String, Value>,
) -> impl Iterator<Item = (String, String)> + 'a {
    params.iter().filter_map(|param| {
        let (first, rest) = param.path.split_first()?;
        let value = rest
            .iter()
            .try_fold(arguments.get(first)?, |value, key| value.get(key))?;
        let text = match value {
            Value::String(text) => text.clone(),
            Value::Bool(_) | Value::Number(_) => value.to_string(),
            _ => return None,
        };
        Some((format!("mcp-param-{}", param.header), plain(&text)))
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::random::repeat;

    fn sent(schema: &Value, arguments: &Value) -> Option<Vec<(String, String)>> {
        let params = annotated(schema)?;
        Some(headers(&params, arguments.as_object()?).collect())
    }

    #[test]
    fn sends_annotated_arguments_as_headers() {
        let schema = json!({ "properties": {
            "name": { "type": "string", "x-mcp-header": "Tenant" },
            "deep": { "type": "object", "properties": {
                "count": { "type": "integer", "x-mcp-header": "Count" }
            } },
            "plain": { "type": "string" }
        } });
        let found = sent(
            &schema,
            &json!({ "name": "日本 x", "deep": { "count": 7 }, "plain": "b" }),
        );
        let wanted = [("Count", "7"), ("Tenant", "=?base64?5pel5pysIHg=?=")]
            .map(|(name, value)| (format!("mcp-param-{name}"), value.to_owned()));
        assert_eq!(found, Some(wanted.to_vec()));
        assert_eq!(sent(&schema, &json!({ "name": null })), Some(Vec::new()));
        assert_eq!(annotated(&json!({ "type": "object" })), Some(Vec::new()));
    }

    #[test]
    fn refuses_annotations_that_cannot_become_headers() {
        let string = |header: &Value| json!({ "type": "string", "x-mcp-header": header });
        for schema in [
            json!({ "x-mcp-header": "A" }),
            json!({ "properties": { "a": string(&json!("")) } }),
            json!({ "properties": { "a": string(&json!("a b")) } }),
            json!({ "properties": { "a": string(&json!(1)) } }),
            json!({ "properties": { "a": { "type": "number", "x-mcp-header": "A" } } }),
            json!({ "properties": { "a": string(&json!("A")), "b": string(&json!("a")) } }),
            json!({ "properties": { "a": { "items": string(&json!("A")) } } }),
            json!({ "$defs": { "a": string(&json!("A")) } }),
            json!({ "anyOf": [{ "properties": { "a": string(&json!("A")) } }] }),
        ] {
            assert_eq!(annotated(&schema), None, "{schema}");
        }
        let example = json!({ "examples": [{ "x-mcp-header": "A" }] });
        assert_eq!(annotated(&example), Some(Vec::new()));
    }

    #[test]
    fn carries_any_text_in_a_header() {
        repeat(|random| {
            let text = random.text();
            let carried = plain(&text);
            assert!(carried.bytes().all(|byte| (b' '..=b'~').contains(&byte)));
            if carried != text {
                let inside = carried
                    .strip_prefix("=?base64?")
                    .and_then(|rest| rest.strip_suffix("?="))
                    .unwrap();
                assert_eq!(STANDARD.decode(inside).unwrap(), text.as_bytes());
            }
        });
    }

    #[test]
    fn wraps_values_a_header_cannot_carry() {
        for (value, wanted) in [
            ("a b", "a b"),
            ("", ""),
            (" a", "=?base64?IGE=?="),
            ("a\n", "=?base64?YQo=?="),
            ("=?base64?YQ==?=", "=?base64?PT9iYXNlNjQ/WVE9PT89?="),
        ] {
            assert_eq!(plain(value), wanted);
        }
    }
}
