use serde::{Deserialize, Serialize};
use serde_json::{Map, Number, Value};

use crate::json::Text;

type Meta = Map<String, Value>;

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    User,
    Assistant,
}

impl Role {
    pub const fn name(self) -> &'static str {
        match self {
            Self::User => "user",
            Self::Assistant => "assistant",
        }
    }
}

#[derive(Deserialize, Serialize)]
struct Notes {
    #[serde(skip_serializing_if = "Option::is_none")]
    audience: Option<Vec<Role>>,
    #[serde(rename = "lastModified", skip_serializing_if = "Option::is_none")]
    modified: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    priority: Option<Number>,
}

#[derive(Deserialize, Serialize)]
struct Icon {
    #[serde(rename = "mimeType", skip_serializing_if = "Option::is_none")]
    mime: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    sizes: Option<Vec<String>>,
    src: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    theme: Option<String>,
}

#[derive(Deserialize)]
pub struct Plain<'a> {
    #[serde(borrow)]
    text: Text<'a>,
}

#[derive(Deserialize)]
pub struct Media<'a> {
    #[serde(rename = "data", borrow)]
    _data: Text<'a>,
    #[serde(rename = "mimeType")]
    mime: Text<'a>,
}

#[derive(Deserialize, Serialize)]
struct Held {
    #[serde(rename = "_meta", skip_serializing_if = "Option::is_none")]
    meta: Option<Meta>,
    #[serde(skip_serializing_if = "Option::is_none")]
    blob: Option<String>,
    #[serde(rename = "mimeType", skip_serializing_if = "Option::is_none")]
    mime: Option<String>,
    #[serde(skip_serializing)]
    text: Option<String>,
    uri: String,
}

#[derive(Deserialize, Serialize)]
pub struct Embedded {
    #[serde(rename = "_meta", skip_serializing_if = "Option::is_none")]
    meta: Option<Meta>,
    #[serde(skip_serializing_if = "Option::is_none")]
    annotations: Option<Notes>,
    resource: Held,
}

#[derive(Deserialize, Serialize)]
pub struct Linked {
    #[serde(rename = "_meta", skip_serializing_if = "Option::is_none")]
    meta: Option<Meta>,
    #[serde(skip_serializing_if = "Option::is_none")]
    annotations: Option<Notes>,
    #[serde(skip_serializing_if = "Option::is_none")]
    description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    icons: Option<Vec<Icon>>,
    #[serde(rename = "mimeType", skip_serializing_if = "Option::is_none")]
    mime: Option<String>,
    name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    size: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    title: Option<String>,
    uri: String,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Block<'a> {
    #[serde(borrow)]
    Text(Plain<'a>),
    Image(Media<'a>),
    Audio(Media<'a>),
    Resource(Embedded),
    ResourceLink(Linked),
}

#[derive(Serialize)]
struct Tagged<'a, T> {
    #[serde(flatten)]
    block: T,
    #[serde(rename = "type")]
    kind: &'a str,
}

fn printed(kind: &str, block: impl Serialize) -> Result<String, serde_json::Error> {
    serde_json::to_value(Tagged { block, kind }).map(|value| value.to_string())
}

impl Block<'_> {
    pub fn shown(self) -> Result<String, serde_json::Error> {
        match self {
            Self::Text(Plain { text }) => Ok(text.into_owned()),
            Self::Image(Media { mime, .. }) => Ok(format!("[image {}]", mime.0)),
            Self::Audio(Media { mime, .. }) => Ok(format!("[audio {}]", mime.0)),
            Self::ResourceLink(found) => printed("resource_link", found),
            Self::Resource(mut found) => match (found.resource.text.take(), &found.resource.blob) {
                (Some(text), _) => Ok(text),
                (None, Some(_)) => printed("resource", found),
                (None, None) => Err(serde::de::Error::missing_field("text")),
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn text_of(block: &Value) -> Option<String> {
        let text = block.to_string();
        let block: Block<'_> = serde_json::from_str(&text).ok()?;
        block.shown().ok()
    }

    #[test]
    fn shows_every_kind_of_block() {
        for (block, wanted) in [
            (json!({ "type": "text", "text": "a\"b" }), "a\"b"),
            (
                json!({ "type": "image", "data": "AA==", "mimeType": "image/png" }),
                "[image image/png]",
            ),
            (
                json!({ "type": "resource", "resource": { "uri": "a:b", "text": "t" } }),
                "t",
            ),
            (
                json!({ "type": "resource", "resource": { "uri": "a:b", "blob": "AA==", "x": 1 } }),
                r#"{"resource":{"blob":"AA==","uri":"a:b"},"type":"resource"}"#,
            ),
            (
                json!({ "type": "resource_link", "uri": "a:b", "name": "n", "x": 1,
                    "annotations": { "priority": 0.8, "audience": ["user"] } }),
                r#"{"annotations":{"audience":["user"],"priority":0.8},"name":"n","type":"resource_link","uri":"a:b"}"#,
            ),
        ] {
            assert_eq!(text_of(&block).as_deref(), Some(wanted), "{block}");
        }
    }

    #[test]
    fn refuses_what_is_not_a_block() {
        for block in [
            json!({ "type": "video", "text": "a" }),
            json!({ "type": "text" }),
            json!({ "text": "a" }),
            json!({ "type": "image", "data": "AA==" }),
            json!({ "type": "resource", "resource": { "uri": "a:b" } }),
            json!({ "type": "resource_link", "uri": "a:b" }),
        ] {
            assert_eq!(text_of(&block), None, "{block}");
        }
    }
}
