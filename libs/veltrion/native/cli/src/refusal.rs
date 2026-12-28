use serde::Deserialize;
use serde_json::{Map, Value};

use crate::json::Text;
use crate::model::{Problem, Supporting};
use crate::wire::Broken;

pub const MODERN: &str = "2026-07-28";

pub type Fields = Map<String, Value>;

#[derive(Debug, PartialEq, Eq)]
pub enum Refusal {
    Rpc {
        code: i32,
        message: String,
        takes_modern: bool,
    },
    Status(u16),
    Late,
    Lost,
}

impl From<Broken> for Refusal {
    fn from(broken: Broken) -> Self {
        match broken {
            Broken::Timeout => Self::Late,
            Broken::Connect | Broken::Request | Broken::Untrusting => Self::Lost,
        }
    }
}

impl From<Problem<'_>> for Refusal {
    fn from(problem: Problem<'_>) -> Self {
        let supporting = problem
            .data
            .and_then(|data| Supporting::deserialize(data).ok());
        Self::Rpc {
            code: problem.code,
            message: problem.message.into_owned(),
            takes_modern: supporting.is_some_and(|found| lists_modern(&found.supported)),
        }
    }
}

pub fn lists_modern(versions: &[Text<'_>]) -> bool {
    versions.iter().any(|version| version.0 == MODERN)
}
