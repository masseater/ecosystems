use std::io::Write as _;

#[derive(Debug)]
pub struct Fail {
    pub message: String,
    pub next: Option<String>,
    pub code: u8,
}

pub const EXIT_FAILURE: u8 = 1;
pub const EXIT_MISSING_ENV: u8 = 2;

impl Fail {
    pub fn new(message: impl Into<String>, next: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            next: Some(next.into()),
            code: EXIT_FAILURE,
        }
    }

    pub fn bare(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            next: None,
            code: EXIT_FAILURE,
        }
    }

    #[must_use]
    pub const fn with_code(mut self, code: u8) -> Self {
        self.code = code;
        self
    }

    pub fn render(&self) -> String {
        match &self.next {
            Some(next) => format!("{}\nNext: {next}\n", self.message),
            None => format!("{}\n", self.message),
        }
    }

    pub fn print(&self) {
        let _ = std::io::stderr().write_all(self.render().as_bytes());
    }
}
