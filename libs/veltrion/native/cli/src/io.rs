use std::io::{Read, Write};

use crate::auth::Lookup;

pub struct Io<'a> {
    pub out: &'a mut dyn Write,
    pub input: &'a mut dyn Read,
    pub env: &'a Lookup<'a>,
}
