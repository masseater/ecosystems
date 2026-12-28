use std::io::{ErrorKind, Read, Write};

use crate::fail::Fail;
use crate::wire::Wire;

pub type Lookup<'a> = dyn Fn(&str) -> Option<String> + 'a;

pub struct Io<'a> {
    pub out: &'a mut dyn Write,
    pub input: &'a mut dyn Read,
    pub env: &'a Lookup<'a>,
    pub wire: &'a mut dyn Wire,
}

pub fn written(result: std::io::Result<()>) -> Result<(), Fail> {
    match result {
        Err(error) if error.kind() != ErrorKind::BrokenPipe => {
            Err(Fail::bare("Cannot write to stdout."))
        }
        _ => Ok(()),
    }
}

macro_rules! say {
    ($out:expr, $($arg:tt)*) => {
        $crate::io::written(writeln!($out, $($arg)*))?
    };
}

pub(crate) use say;
