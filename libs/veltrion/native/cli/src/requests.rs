use std::time::Duration;

use serde_json::{Value, json};

use crate::model::Wanted;
use crate::refusal::{Fields, Refusal};

const METHOD_NOT_FOUND: i32 = -32601;
const INVALID_PARAMS: i32 = -32602;

const FULFILLED: [&str; 3] = ["elicitation/create", "roots/list", "sampling/createMessage"];

struct Declined {
    code: i32,
    message: String,
}

fn result_of(method: &str, params: Option<&Value>) -> Result<Value, Declined> {
    match method {
        "ping" => Ok(json!({})),
        "roots/list" => Ok(json!({ "roots": [] })),
        "elicitation/create" => {
            let mode = params
                .and_then(|params| params.get("mode"))
                .and_then(Value::as_str)
                .unwrap_or("form");
            Err(Declined {
                code: INVALID_PARAMS,
                message: format!("client does not support elicitation mode \"{mode}\""),
            })
        }
        other => Err(Declined {
            code: METHOD_NOT_FOUND,
            message: other.to_owned(),
        }),
    }
}

pub fn answer(id: &Value, method: &str, params: Option<&Value>) -> String {
    let (key, value) = match result_of(method, params) {
        Ok(result) => ("result", result),
        Err(Declined { code, message }) => ("error", json!({ "code": code, "message": message })),
    };
    format!(r#"{{"jsonrpc":"2.0","id":{id},"{key}":{value}}}"#)
}

pub fn fulfil(wanted: Wanted, fields: &mut Fields, round: usize) -> Result<Duration, Refusal> {
    let mut responses = Fields::new();
    for (key, request) in wanted.input_requests.unwrap_or_default() {
        let method = request
            .get("method")
            .and_then(Value::as_str)
            .filter(|method| FULFILLED.contains(method))
            .ok_or(Refusal::Lost)?;
        let result = result_of(method, request.get("params")).map_err(|declined| Refusal::Rpc {
            code: declined.code,
            message: declined.message,
            takes_modern: false,
        })?;
        responses.insert(key, result);
    }
    fields.remove("inputResponses");
    fields.remove("requestState");
    let delay = if responses.is_empty() {
        if wanted.request_state.is_none() {
            return Err(Refusal::Lost);
        }
        Duration::from_millis((50 << round.min(3)).min(250))
    } else {
        fields.insert("inputResponses".to_owned(), responses.into());
        Duration::ZERO
    };
    if let Some(state) = wanted.request_state {
        fields.insert("requestState".to_owned(), state.into());
    }
    Ok(delay)
}
