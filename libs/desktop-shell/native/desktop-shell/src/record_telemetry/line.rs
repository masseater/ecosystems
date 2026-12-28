#[cfg(blood)]
#[expect(
    unsafe_code,
    reason = "the Blood library takes a slice as a pointer and a length"
)]
fn write_line(batch: &[u8], line: &mut [u8]) -> usize {
    unsafe extern "C" {
        fn desktop_shell_line(
            batch: *const u8,
            batch_length: usize,
            line: *mut u8,
            line_length: usize,
        ) -> usize;
    }
    unsafe { desktop_shell_line(batch.as_ptr(), batch.len(), line.as_mut_ptr(), line.len()) }
}

#[cfg(blood)]
pub fn line_of(batch: &[u8]) -> Option<Vec<u8>> {
    let mut line = vec![0; batch.len() + 1];
    let mut length = write_line(batch, &mut line);
    if length > line.len() {
        line.resize(length, 0);
        length = write_line(batch, &mut line);
    }
    line.truncate(length);
    (length > 0).then_some(line)
}

#[cfg(not(blood))]
pub fn line_of(batch: &[u8]) -> Option<Vec<u8>> {
    let batch: serde_json::Value = serde_json::from_slice(batch).ok()?;
    let mut line = serde_json::to_vec(&batch).ok()?;
    line.push(b'\n');
    Some(line)
}

#[cfg(test)]
mod tests {
    use serde_json::{Map, Value, json};

    use super::line_of;

    struct Random(u64);

    impl Random {
        fn next(&mut self) -> u64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            self.0
        }

        fn below(&mut self, limit: u64) -> u64 {
            self.next() % limit
        }

        fn text(&mut self) -> String {
            let parts = [
                "a", "Z", "\"", "\\", "/", "\n", "\u{1}", "\u{7f}", "é", "曲", "😀", "\u{2028}",
            ];
            (0..self.below(6))
                .map(|_| parts[usize::try_from(self.below(12)).unwrap()])
                .collect()
        }

        fn number(&mut self) -> Value {
            let bits = self.next();
            let float = f64::from_bits(bits);
            let short = format!("-{}e-{}", self.below(100_000), self.below(20));
            match self.below(5) {
                0 => json!(bits),
                1 => json!(bits.cast_signed()),
                2 => json!(bits % 1000),
                3 => json!(short.parse::<f64>().unwrap()),
                _ if float.is_finite() => json!(float),
                _ => json!(0.5),
            }
        }

        fn value(&mut self, depth: u64) -> Value {
            match self.below(if depth == 0 { 4 } else { 6 }) {
                0 => Value::Null,
                1 => json!(self.below(2) == 0),
                2 => self.number(),
                3 => Value::String(self.text()),
                4 => (0..self.below(5)).map(|_| self.value(depth - 1)).collect(),
                _ => (0..self.below(5))
                    .map(|_| (self.text(), self.value(depth - 1)))
                    .collect::<Map<_, _>>()
                    .into(),
            }
        }
    }

    #[test]
    fn writes_any_batch_as_the_same_line_however_it_is_spaced() {
        let mut random = Random(0x9e37_79b9_7f4a_7c15);
        for _ in 0..2000 {
            let batch = random.value(5);
            let line = format!("{batch}\n");
            assert_eq!(line_of(line.as_bytes()).as_deref(), Some(line.as_bytes()));
            let spaced = serde_json::to_vec_pretty(&batch).unwrap();
            assert_eq!(line_of(&spaced).as_deref(), Some(line.as_bytes()));
        }
    }

    #[test]
    fn makes_room_for_numbers_that_grow() {
        assert_eq!(
            line_of(b"[1e15,1e15,1E3]").as_deref(),
            Some(&b"[1000000000000000.0,1000000000000000.0,1000.0]\n"[..])
        );
    }

    #[test]
    fn keeps_the_last_of_members_with_the_same_name() {
        assert_eq!(
            line_of(br#"{"b":1,"a":2,"b":3}"#).as_deref(),
            Some(&b"{\"a\":2,\"b\":3}\n"[..])
        );
    }

    #[test]
    fn refuses_what_is_not_json() {
        for text in ["", "not json", "{} {}", "[1e400]", r#"["\ud83d"]"#, "[1,]"] {
            assert_eq!(line_of(text.as_bytes()), None, "{text}");
        }
        assert_eq!(line_of(b"[\"\xff\"]"), None);
    }
}
