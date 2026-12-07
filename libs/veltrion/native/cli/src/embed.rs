use serde::{Deserialize, Serialize};

use crate::auth::Auth;
use crate::fail::Fail;
use crate::macho;

pub const MAGIC: &[u8] = b"VLTN1";
const LENGTH: usize = 8;
const PADDING: usize = 16;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Config {
    pub name: String,
    pub url: String,
    pub auth: Vec<Auth>,
}

impl Config {
    pub fn host(&self) -> String {
        reqwest::Url::parse(&self.url)
            .ok()
            .and_then(|url| url.host_str().map(str::to_owned))
            .unwrap_or_default()
    }
}

fn end_of_data(bytes: &[u8]) -> usize {
    let end = if macho::is_macho(bytes) {
        macho::signature_offset(bytes)
            .filter(|offset| *offset <= bytes.len())
            .unwrap_or(bytes.len())
    } else {
        bytes.len()
    };
    let floor = end.saturating_sub(PADDING);
    let mut trimmed = end;
    while trimmed > floor && bytes[trimmed - 1] == 0 {
        trimmed -= 1;
    }
    trimmed
}

pub fn payload_of(bytes: &[u8]) -> Option<&[u8]> {
    let end = end_of_data(bytes);
    let magic_at = end.checked_sub(MAGIC.len())?;
    if &bytes[magic_at..end] != MAGIC {
        return None;
    }
    let length_at = magic_at.checked_sub(LENGTH)?;
    let length = u64::from_le_bytes(bytes[length_at..magic_at].try_into().ok()?);
    let start = length_at.checked_sub(usize::try_from(length).ok()?)?;
    Some(&bytes[start..length_at])
}

pub fn footer_for(payload: &[u8]) -> Vec<u8> {
    let mut footer = Vec::with_capacity(payload.len() + LENGTH + MAGIC.len());
    footer.extend_from_slice(payload);
    footer.extend_from_slice(&(payload.len() as u64).to_le_bytes());
    footer.extend_from_slice(MAGIC);
    footer
}

pub fn own_bytes() -> Result<Vec<u8>, Fail> {
    std::env::current_exe()
        .and_then(std::fs::read)
        .map_err(|_| Fail::bare("Cannot read this executable."))
}

pub fn own_config() -> Result<Option<Config>, Fail> {
    let bytes = own_bytes()?;
    payload_of(&bytes).map_or(Ok(None), |payload| {
        serde_json::from_slice(payload)
            .map(Some)
            .map_err(|_| Fail::bare("This executable is damaged. Wrap it again."))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_back_what_it_writes() {
        let mut bytes = vec![7u8; 100];
        bytes.extend(footer_for(b"{\"a\":1}"));
        assert_eq!(payload_of(&bytes), Some(&b"{\"a\":1}"[..]));
        assert_eq!(payload_of(&[7u8; 100]), None);
    }

    #[test]
    fn finds_the_footer_before_a_macho_signature() {
        let mut bytes = macho::tests::sample();
        macho::strip_signature(&mut bytes).unwrap();
        bytes.extend(footer_for(b"xyz"));
        let footer_end = bytes.len();
        bytes.resize(footer_end.next_multiple_of(16), 0);
        let signature_at = u32::try_from(bytes.len()).unwrap();
        bytes.extend_from_slice(&[0xee; 64]);
        let mut patched = macho::tests::sample();
        patched.truncate(0xc00);
        let command = 32 + 72;
        patched[command + 8..command + 12].copy_from_slice(&signature_at.to_le_bytes());
        bytes[..0xc00].copy_from_slice(&patched[..0xc00]);
        assert_eq!(payload_of(&bytes), Some(&b"xyz"[..]));
    }
}
