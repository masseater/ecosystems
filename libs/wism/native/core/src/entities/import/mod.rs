#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Target {
    File(String),
    Module(Vec<String>),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Edge {
    pub from: String,
    pub specifier: String,
    pub target: Target,
    pub line: usize,
    pub column: usize,
    pub wildcard: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Use {
    pub from: String,
    pub declaration: String,
    pub target: String,
    pub name: String,
    pub type_only: bool,
    pub line: usize,
    pub column: usize,
}
