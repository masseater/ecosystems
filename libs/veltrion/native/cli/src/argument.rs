use serde_json::Value;

const DEEPEST: usize = 16;

fn names_kind(kind: &Value, wanted: &str) -> bool {
    match kind {
        Value::String(kind) => kind == wanted,
        Value::Array(kinds) => kinds.iter().any(|kind| kind == wanted),
        _ => false,
    }
}

const fn kind_of(value: &Value) -> &'static str {
    match value {
        Value::Null => "null",
        Value::Bool(_) => "boolean",
        Value::Number(_) => "number",
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    }
}

fn accepts(root: &Value, schema: &Value, wanted: &str, depth: usize) -> bool {
    if depth == DEEPEST {
        return false;
    }
    if schema
        .get("type")
        .is_some_and(|kind| names_kind(kind, wanted))
    {
        return true;
    }
    if schema.get("type").is_none()
        && schema
            .get("const")
            .into_iter()
            .chain(
                schema
                    .get("enum")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten(),
            )
            .any(|value| kind_of(value) == wanted)
    {
        return true;
    }
    let referred = schema
        .get("$ref")
        .and_then(Value::as_str)
        .and_then(|reference| reference.strip_prefix('#'))
        .and_then(|pointer| root.pointer(pointer));
    ["anyOf", "oneOf", "allOf"]
        .into_iter()
        .filter_map(|key| schema.get(key).and_then(Value::as_array))
        .flatten()
        .chain(referred)
        .any(|branch| accepts(root, branch, wanted, depth + 1))
}

pub fn typed(schema: Option<&Value>, key: &str, text: String) -> Value {
    let parsed = serde_json::from_str::<Value>(&text).ok();
    let property = schema.and_then(|root| Some((root, root.get("properties")?.get(key)?)));
    let Some((root, schema)) = property else {
        return parsed.unwrap_or(Value::String(text));
    };
    match parsed {
        Some(value @ (Value::Array(_) | Value::Object(_)))
            if accepts(root, schema, kind_of(&value), 0) =>
        {
            value
        }
        Some(value) if !accepts(root, schema, "string", 0) => value,
        _ => Value::String(text),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::random::repeat;

    fn sent(schema: &Value, text: &str) -> Value {
        let input = json!({
            "type": "object",
            "properties": { "key": schema },
            "$defs": { "id": { "type": "string" }, "loop": { "$ref": "#/$defs/loop" } }
        });
        typed(Some(&input), "key", text.to_owned())
    }

    #[test]
    fn keeps_text_as_text_wherever_the_schema_takes_a_string() {
        for schema in [
            json!({ "type": "string" }),
            json!({ "type": ["string", "null"] }),
            json!({ "anyOf": [{ "type": "string" }, { "type": "null" }] }),
            json!({ "oneOf": [{ "type": "integer" }, { "$ref": "#/$defs/id" }] }),
            json!({ "allOf": [{ "$ref": "#/$defs/id" }] }),
            json!({ "$ref": "#/$defs/id" }),
            json!({ "enum": ["12345", "2"] }),
            json!({ "const": "12345" }),
        ] {
            assert_eq!(sent(&schema, "12345"), json!("12345"), "{schema}");
        }
    }

    #[test]
    fn parses_what_the_schema_does_not_take_as_a_string() {
        for schema in [
            json!({ "type": "integer" }),
            json!({ "anyOf": [{ "type": "integer" }, { "type": "null" }] }),
            json!({ "enum": [12345, 2] }),
            json!({ "$ref": "#/$defs/loop" }),
            json!({ "$ref": "#/$defs/absent" }),
            json!({}),
        ] {
            assert_eq!(sent(&schema, "12345"), json!(12345), "{schema}");
        }
    }

    #[test]
    fn sends_the_text_or_the_json_it_spells_under_any_schema() {
        repeat(|random| {
            let schema = random.schema(4);
            let text = random.pick(&["1", "null", "[1]", "{}", "\"a\"", "a", "", "1e400"]);
            let sent = typed(Some(&schema), "key", text.to_owned());
            let spelled = serde_json::from_str::<Value>(text).ok();
            assert!(
                sent == text || Some(&sent) == spelled.as_ref(),
                "{schema} {text}: {sent}"
            );
        });
    }

    #[test]
    fn prefers_a_list_or_an_object_that_the_schema_takes() {
        let either = json!({ "anyOf": [{ "type": "string" }, { "type": "array" }] });
        assert_eq!(sent(&either, r#"["bug"]"#), json!(["bug"]));
        assert_eq!(sent(&either, "bug"), json!("bug"));
        assert_eq!(sent(&json!({ "type": "string" }), "{}"), json!("{}"));
    }
}
