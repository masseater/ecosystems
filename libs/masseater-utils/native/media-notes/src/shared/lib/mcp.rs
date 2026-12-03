use rmcp::model::{CallToolResult, ContentBlock};
use serde::Serialize;

use crate::shared::lib::Outcome;

pub fn answer<T: Serialize>(outcome: Outcome<T>) -> CallToolResult {
    match outcome.and_then(|value| Ok(serde_json::to_value(&value)?)) {
        Ok(value) if value.is_object() => CallToolResult::structured(value),
        Ok(value) => CallToolResult::success(vec![ContentBlock::text(value.to_string())]),
        Err(failure) => CallToolResult::error(vec![ContentBlock::text(failure.message)]),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::answer;
    use crate::shared::lib::Failure;

    #[test]
    fn an_object_comes_back_as_structured_content() {
        let result = answer(Ok(json!({ "songs": [] })));
        assert_eq!(result.structured_content, Some(json!({ "songs": [] })));
        assert_eq!(result.is_error, Some(false));
    }

    #[test]
    fn a_failure_comes_back_as_an_error_without_structure() {
        let result = answer::<()>(Err(Failure::new("nope")));
        assert_eq!(result.structured_content, None);
        assert_eq!(result.is_error, Some(true));
    }
}
