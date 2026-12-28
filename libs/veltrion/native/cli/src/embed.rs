use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom, Write};

use serde::{Deserialize, Serialize};
use url::Url;

use crate::auth::Auth;
use crate::fail::Fail;
use crate::macho::Header;

const MAGIC: &[u8; 5] = b"VLTN1";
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
        Url::parse(&self.url)
            .ok()
            .and_then(|url| url.host_str().map(str::to_owned))
            .unwrap_or_default()
    }
}

fn read_at(file: &mut (impl Read + Seek), from: u64, length: u64) -> io::Result<Vec<u8>> {
    file.seek(SeekFrom::Start(from))?;
    let mut bytes = Vec::new();
    file.take(length).read_to_end(&mut bytes)?;
    Ok(bytes)
}

fn payload_in(file: &mut (impl Read + Seek)) -> io::Result<Option<Vec<u8>>> {
    let whole = file.seek(SeekFrom::End(0))?;
    let end = Header::read(file)?
        .and_then(|header| header.signature_offset())
        .filter(|offset| *offset <= whole)
        .unwrap_or(whole);
    let room = end.min((LENGTH + MAGIC.len() + PADDING) as u64);
    let tail = read_at(file, end - room, room)?;
    let padding = tail
        .iter()
        .rev()
        .take(PADDING)
        .take_while(|byte| **byte == 0)
        .count();
    let Some((before, length)) = tail[..tail.len() - padding]
        .strip_suffix(MAGIC)
        .and_then(<[u8]>::split_last_chunk)
    else {
        return Ok(None);
    };
    let length = u64::from_le_bytes(*length);
    let payload_end = end - room + before.len() as u64;
    payload_end
        .checked_sub(length)
        .map(|start| read_at(file, start, length))
        .transpose()
}

pub fn seal(
    base: &mut (impl Read + Seek),
    config: &Config,
    out: &mut impl Write,
) -> Result<(), Fail> {
    let payload =
        serde_json::to_vec(config).map_err(|_| Fail::bare("Cannot encode the settings."))?;
    let unreadable = |_| Fail::bare("Cannot read this executable.");
    let unwritable = |_| Fail::bare("Cannot write the executable.");
    let whole = base.seek(SeekFrom::End(0)).map_err(unreadable)?;
    let mut header = Header::read(base).map_err(unreadable)?;
    let end = header
        .as_ref()
        .and_then(Header::signature_offset)
        .unwrap_or(whole);
    let added = (payload.len() + LENGTH + MAGIC.len()) as u64;
    if let Some(header) = &mut header {
        header
            .strip_signature()
            .and_then(|()| header.cover(end + added))
            .map_err(|reason| Fail::bare(format!("Cannot wrap this macOS binary: {reason}.")))?;
    }
    let head = header.as_ref().map_or(&[][..], Header::bytes);
    let from = head.len() as u64;
    out.write_all(head).map_err(unwritable)?;
    base.seek(SeekFrom::Start(from)).map_err(unreadable)?;
    io::copy(&mut base.take(end.saturating_sub(from)), out).map_err(unwritable)?;
    out.write_all(&payload)
        .and_then(|()| out.write_all(&(payload.len() as u64).to_le_bytes()))
        .and_then(|()| out.write_all(MAGIC))
        .map_err(unwritable)
}

pub fn own_file() -> Result<File, Fail> {
    std::env::current_exe()
        .and_then(File::open)
        .map_err(|_| Fail::bare("Cannot read this executable."))
}

pub fn own_config() -> Result<Option<Config>, Fail> {
    payload_in(&mut own_file()?)
        .map_err(|_| Fail::bare("Cannot read this executable."))?
        .map(|payload| {
            serde_json::from_slice(&payload)
                .map_err(|_| Fail::bare("This executable is damaged. Wrap it again."))
        })
        .transpose()
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use super::*;
    use crate::macho::tests::{SIGNED_AT, header_of, signed};
    use crate::random::{Random, repeat};

    fn config(random: &mut Random) -> Config {
        Config {
            name: "cli".to_owned(),
            url: "https://a.example/mcp".to_owned(),
            auth: vec![Auth::Query {
                name: random.text(),
                env: "KEY".to_owned(),
            }],
        }
    }

    fn sealed(base: &[u8], config: &Config) -> Vec<u8> {
        let mut out = Vec::new();
        seal(&mut Cursor::new(base), config, &mut out).unwrap();
        out
    }

    fn read_back(file: &[u8]) -> Option<Config> {
        payload_in(&mut Cursor::new(file))
            .unwrap()
            .map(|payload| serde_json::from_slice(&payload).unwrap())
    }

    #[test]
    fn reads_back_what_it_sealed_through_any_padding() {
        repeat(|random| {
            let base = random.bytes(64);
            let config = config(random);
            let mut file = sealed(&base, &config);
            assert!(file.starts_with(&base));
            file.resize(file.len() + random.below(PADDING + 1), 0);
            assert_eq!(read_back(&file), Some(config));
        });
    }

    #[test]
    fn finds_no_settings_in_other_files() {
        repeat(|random| {
            let mut file = random.bytes(64);
            assert_eq!(read_back(&file), None);
            file.extend(u64::MAX.to_le_bytes());
            file.extend(MAGIC);
            assert_eq!(read_back(&file), None);
        });
    }

    #[test]
    fn replaces_the_signature_of_a_macos_executable() {
        repeat(|random| {
            let base = signed();
            let config = config(random);
            let mut file = sealed(&base, &config);
            assert_eq!(header_of(&file).signature_offset(), None);
            let commands = header_of(&base).bytes().len();
            assert_eq!(file[commands..SIGNED_AT], base[commands..SIGNED_AT]);
            assert_eq!(read_back(&file), Some(config.clone()));

            file.resize(file.len().next_multiple_of(PADDING), 0);
            let signature_at = file.len() as u32;
            file.extend([0xee; 64]);
            let again = commands - 16 - 24;
            file[..commands].copy_from_slice(header_of(&base).bytes());
            file[again + 8..again + 12].copy_from_slice(&signature_at.to_le_bytes());
            assert_eq!(
                header_of(&file).signature_offset(),
                Some(signature_at.into())
            );
            assert_eq!(read_back(&file), Some(config));
        });
    }
}
