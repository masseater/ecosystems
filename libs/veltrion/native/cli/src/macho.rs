use std::io::{Read, Seek, SeekFrom};

const MAGIC_64: u32 = 0xfeed_facf;
const LC_SEGMENT_64: u32 = 0x19;
const LC_CODE_SIGNATURE: u32 = 0x1d;
const HEADER_SIZE: usize = 32;
const NCMDS_AT: usize = 16;
const SIZEOFCMDS_AT: usize = 20;
const SEGNAME_AT: usize = 8;
const VMSIZE_AT: usize = 32;
const FILEOFF_AT: usize = 40;
const FILESIZE_AT: usize = 48;
const DATAOFF_AT: usize = 8;
const PAGE: u64 = 0x4000;
const LINKEDIT: &[u8; 16] = b"__LINKEDIT\0\0\0\0\0\0";

const DAMAGED: &str = "the Mach-O load commands do not parse";

fn u32_at(bytes: &[u8], at: usize) -> Option<u32> {
    bytes
        .get(at..)?
        .first_chunk()
        .map(|found| u32::from_le_bytes(*found))
}

fn u64_at(bytes: &[u8], at: usize) -> Option<u64> {
    bytes
        .get(at..)?
        .first_chunk()
        .map(|found| u64::from_le_bytes(*found))
}

fn put(bytes: &mut [u8], at: usize, value: &[u8]) -> Option<()> {
    bytes
        .get_mut(at..)?
        .get_mut(..value.len())?
        .copy_from_slice(value);
    Some(())
}

pub struct Header(Vec<u8>);

struct Command {
    offset: usize,
    kind: u32,
    size: usize,
}

impl Header {
    pub fn read(file: &mut (impl Read + Seek)) -> std::io::Result<Option<Self>> {
        file.seek(SeekFrom::Start(0))?;
        let mut bytes = Vec::new();
        file.take(HEADER_SIZE as u64).read_to_end(&mut bytes)?;
        if u32_at(&bytes, 0) != Some(MAGIC_64) {
            return Ok(None);
        }
        let size = u32_at(&bytes, SIZEOFCMDS_AT).unwrap_or(0);
        file.take(size.into()).read_to_end(&mut bytes)?;
        Ok(Some(Self(bytes)))
    }

    pub fn bytes(&self) -> &[u8] {
        &self.0
    }

    fn commands(&self) -> Option<Vec<Command>> {
        let mut offset = HEADER_SIZE;
        (0..u32_at(&self.0, NCMDS_AT)?)
            .map(|_| {
                let kind = u32_at(&self.0, offset)?;
                let size = u32_at(&self.0, offset + 4)? as usize;
                let command = Command { offset, kind, size };
                offset += size;
                (size >= 8 && offset <= self.0.len()).then_some(command)
            })
            .collect()
    }

    pub fn signature_offset(&self) -> Option<u64> {
        let signature = self
            .commands()?
            .into_iter()
            .find(|command| command.kind == LC_CODE_SIGNATURE)?;
        u32_at(&self.0, signature.offset + DATAOFF_AT).map(u64::from)
    }

    pub fn strip_signature(&mut self) -> Result<(), &'static str> {
        let commands = self.commands().ok_or(DAMAGED)?;
        let Some(signature) = commands
            .iter()
            .find(|command| command.kind == LC_CODE_SIGNATURE)
        else {
            return Ok(());
        };
        let end = commands
            .last()
            .map_or(HEADER_SIZE, |last| last.offset + last.size);
        let after = signature.offset + signature.size;
        self.0.copy_within(after..end, signature.offset);
        self.0[end - signature.size..end].fill(0);
        let count = commands.len() as u32 - 1;
        let total = (end - signature.size - HEADER_SIZE) as u32;
        put(&mut self.0, NCMDS_AT, &count.to_le_bytes())
            .and_then(|()| put(&mut self.0, SIZEOFCMDS_AT, &total.to_le_bytes()))
            .ok_or(DAMAGED)
    }

    pub fn cover(&mut self, length: u64) -> Result<(), &'static str> {
        let segment = self
            .commands()
            .ok_or(DAMAGED)?
            .into_iter()
            .find(|command| {
                command.kind == LC_SEGMENT_64
                    && self
                        .0
                        .get(command.offset + SEGNAME_AT..)
                        .is_some_and(|name| name.starts_with(LINKEDIT))
            })
            .ok_or("the binary has no __LINKEDIT segment")?
            .offset;
        let start = u64_at(&self.0, segment + FILEOFF_AT).ok_or("bad __LINKEDIT")?;
        let size = length
            .checked_sub(start)
            .ok_or("__LINKEDIT starts past the end of the file")?;
        let pages = size.div_ceil(PAGE) * PAGE;
        put(&mut self.0, segment + FILESIZE_AT, &size.to_le_bytes())
            .and_then(|()| put(&mut self.0, segment + VMSIZE_AT, &pages.to_le_bytes()))
            .ok_or("bad __LINKEDIT")
    }
}

#[cfg(test)]
pub mod tests {
    use std::io::Cursor;

    use super::*;
    use crate::random::{Random, repeat};

    pub const SIGNED_AT: usize = 0xc00;

    fn command(kind: u32, body: &[u8]) -> Vec<u8> {
        let mut command = kind.to_le_bytes().to_vec();
        command.extend((body.len() as u32 + 8).to_le_bytes());
        command.extend(body);
        command
    }

    fn executable(commands: &[Vec<u8>]) -> Vec<u8> {
        let mut bytes = vec![0; HEADER_SIZE];
        bytes.extend(commands.concat());
        let size = (bytes.len() - HEADER_SIZE) as u32;
        put(&mut bytes, 0, &MAGIC_64.to_le_bytes()).unwrap();
        put(&mut bytes, NCMDS_AT, &(commands.len() as u32).to_le_bytes()).unwrap();
        put(&mut bytes, SIZEOFCMDS_AT, &size.to_le_bytes()).unwrap();
        bytes
    }

    fn segment(name: &[u8; 16], from: u64, size: u64) -> Vec<u8> {
        let mut body = name.to_vec();
        for field in [0, size, from, size, 0, 0] {
            body.extend(field.to_le_bytes());
        }
        command(LC_SEGMENT_64, &body)
    }

    pub fn signed() -> Vec<u8> {
        let mut signature = (SIGNED_AT as u32).to_le_bytes().to_vec();
        signature.extend(0x400_u32.to_le_bytes());
        let mut bytes = executable(&[
            segment(b"__TEXT\0\0\0\0\0\0\0\0\0\0", 0, 0x800),
            segment(LINKEDIT, 0x800, 0x800),
            command(LC_CODE_SIGNATURE, &signature),
            command(2, &[7; 16]),
        ]);
        bytes.resize(SIGNED_AT, 0);
        bytes.resize(SIGNED_AT + 0x400, 0xee);
        bytes
    }

    pub fn header_of(bytes: &[u8]) -> Header {
        Header::read(&mut Cursor::new(bytes)).unwrap().unwrap()
    }

    fn damaged(random: &mut Random) -> Vec<u8> {
        let mut bytes = signed();
        for _ in 0..=random.below(6) {
            let at = random.below(HEADER_SIZE + 200);
            let value = random.pick(&[0, 1, 7, 8, 16, 0xff, 0x7fff_ffff, u32::MAX]);
            put(&mut bytes, at.max(4), &value.to_le_bytes()).unwrap();
        }
        bytes.truncate(random.below(bytes.len()).max(4));
        bytes
    }

    #[test]
    fn strips_the_signature_and_covers_appended_data() {
        let mut header = header_of(&signed());
        assert_eq!(header.signature_offset(), Some(SIGNED_AT as u64));
        header.strip_signature().unwrap();
        assert_eq!(header.signature_offset(), None);
        let kinds: Vec<u32> = header
            .commands()
            .unwrap()
            .iter()
            .map(|command| command.kind)
            .collect();
        assert_eq!(kinds, [LC_SEGMENT_64, LC_SEGMENT_64, 2]);
        header.cover(0xc03).unwrap();
        let linkedit = HEADER_SIZE + 72;
        assert_eq!(u64_at(header.bytes(), linkedit + FILESIZE_AT), Some(0x403));
        assert_eq!(u64_at(header.bytes(), linkedit + VMSIZE_AT), Some(PAGE));
        assert_eq!(
            u64_at(header.bytes(), HEADER_SIZE + FILESIZE_AT),
            Some(0x800)
        );
    }

    #[test]
    fn refuses_damaged_load_commands_without_a_panic() {
        repeat(|random| {
            let mut header = header_of(&damaged(random));
            let length = header.bytes().len();
            let _ = header.signature_offset();
            let _ = header.strip_signature();
            let _ = header.cover(random.next());
            assert_eq!(header.bytes().len(), length);
        });
    }
}
