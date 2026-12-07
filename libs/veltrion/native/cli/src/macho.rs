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
const LINKEDIT: &[u8] = b"__LINKEDIT";

fn u32_at(bytes: &[u8], at: usize) -> Option<u32> {
    let slice = bytes.get(at..at + 4)?;
    Some(u32::from_le_bytes(slice.try_into().ok()?))
}

fn u64_at(bytes: &[u8], at: usize) -> Option<u64> {
    let slice = bytes.get(at..at + 8)?;
    Some(u64::from_le_bytes(slice.try_into().ok()?))
}

fn put_u32(bytes: &mut [u8], at: usize, value: u32) {
    bytes[at..at + 4].copy_from_slice(&value.to_le_bytes());
}

fn put_u64(bytes: &mut [u8], at: usize, value: u64) {
    bytes[at..at + 8].copy_from_slice(&value.to_le_bytes());
}

pub fn is_macho(bytes: &[u8]) -> bool {
    u32_at(bytes, 0) == Some(MAGIC_64)
}

struct Command {
    offset: usize,
    kind: u32,
    size: usize,
}

fn commands(bytes: &[u8]) -> Option<Vec<Command>> {
    let count = u32_at(bytes, NCMDS_AT)?;
    let mut offset = HEADER_SIZE;
    let mut found = Vec::new();
    for _ in 0..count {
        let kind = u32_at(bytes, offset)?;
        let size = u32_at(bytes, offset + 4)? as usize;
        if size == 0 {
            return None;
        }
        found.push(Command { offset, kind, size });
        offset += size;
    }
    Some(found)
}

pub fn signature_offset(bytes: &[u8]) -> Option<usize> {
    let found = commands(bytes)?;
    let signature = found
        .iter()
        .find(|command| command.kind == LC_CODE_SIGNATURE)?;
    Some(u32_at(bytes, signature.offset + DATAOFF_AT)? as usize)
}

fn linkedit(bytes: &[u8]) -> Option<usize> {
    commands(bytes)?
        .into_iter()
        .find(|command| {
            command.kind == LC_SEGMENT_64
                && bytes
                    .get(command.offset + SEGNAME_AT..command.offset + SEGNAME_AT + 16)
                    .is_some_and(|name| name.starts_with(LINKEDIT) && name[LINKEDIT.len()] == 0)
        })
        .map(|command| command.offset)
}

pub fn strip_signature(bytes: &mut Vec<u8>) -> Result<(), String> {
    let found = commands(bytes).ok_or("the Mach-O load commands do not parse")?;
    let Some(signature) = found
        .iter()
        .find(|command| command.kind == LC_CODE_SIGNATURE)
    else {
        return Ok(());
    };
    let dataoff =
        u32_at(bytes, signature.offset + DATAOFF_AT).ok_or("bad LC_CODE_SIGNATURE")? as usize;
    let (start, size) = (signature.offset, signature.size);
    let end_of_commands = found
        .last()
        .map_or(HEADER_SIZE, |last| last.offset + last.size);
    bytes.copy_within(start + size..end_of_commands, start);
    bytes[end_of_commands - size..end_of_commands].fill(0);
    let count = u32_at(bytes, NCMDS_AT).ok_or("bad header")?;
    let total = u32_at(bytes, SIZEOFCMDS_AT).ok_or("bad header")?;
    put_u32(bytes, NCMDS_AT, count - 1);
    put_u32(
        bytes,
        SIZEOFCMDS_AT,
        total - u32::try_from(size).map_err(|_| "bad size")?,
    );
    bytes.truncate(dataoff);
    extend_linkedit(bytes)
}

pub fn extend_linkedit(bytes: &mut [u8]) -> Result<(), String> {
    let segment = linkedit(bytes).ok_or("the binary has no __LINKEDIT segment")?;
    let fileoff = u64_at(bytes, segment + FILEOFF_AT).ok_or("bad __LINKEDIT")?;
    let filesize = (bytes.len() as u64)
        .checked_sub(fileoff)
        .ok_or("__LINKEDIT starts past the end of the file")?;
    put_u64(bytes, segment + FILESIZE_AT, filesize);
    put_u64(bytes, segment + VMSIZE_AT, filesize.div_ceil(PAGE) * PAGE);
    Ok(())
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub fn sample() -> Vec<u8> {
        let mut bytes = vec![0u8; 0x1000];
        put_u32(&mut bytes, 0, MAGIC_64);
        put_u32(&mut bytes, NCMDS_AT, 2);
        put_u32(&mut bytes, SIZEOFCMDS_AT, 72 + 16);
        let segment = HEADER_SIZE;
        put_u32(&mut bytes, segment, LC_SEGMENT_64);
        put_u32(&mut bytes, segment + 4, 72);
        bytes[segment + SEGNAME_AT..segment + SEGNAME_AT + LINKEDIT.len()]
            .copy_from_slice(LINKEDIT);
        put_u64(&mut bytes, segment + FILEOFF_AT, 0x800);
        put_u64(&mut bytes, segment + FILESIZE_AT, 0x800);
        let signature = segment + 72;
        put_u32(&mut bytes, signature, LC_CODE_SIGNATURE);
        put_u32(&mut bytes, signature + 4, 16);
        put_u32(&mut bytes, signature + DATAOFF_AT, 0xc00);
        put_u32(&mut bytes, signature + 12, 0x400);
        bytes[0xc00..].fill(0xee);
        bytes
    }

    #[test]
    fn strips_the_signature_and_covers_appended_data() {
        let mut bytes = sample();
        assert_eq!(signature_offset(&bytes), Some(0xc00));
        strip_signature(&mut bytes).unwrap();
        assert_eq!(bytes.len(), 0xc00);
        assert_eq!(signature_offset(&bytes), None);
        assert_eq!(u32_at(&bytes, NCMDS_AT), Some(1));
        bytes.extend_from_slice(&[1, 2, 3]);
        extend_linkedit(&mut bytes).unwrap();
        let segment = linkedit(&bytes).unwrap();
        assert_eq!(u64_at(&bytes, segment + FILESIZE_AT), Some(0xc03 - 0x800));
        assert_eq!(u64_at(&bytes, segment + VMSIZE_AT), Some(PAGE));
    }
}
