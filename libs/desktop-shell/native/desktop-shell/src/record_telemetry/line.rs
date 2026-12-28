use serde::de::IgnoredAny;

pub fn line_of(batch: &[u8]) -> Option<Vec<u8>> {
    let batch = str::from_utf8(batch).ok()?;
    serde_json::from_str::<IgnoredAny>(batch).ok()?;
    let mut line = String::with_capacity(batch.len() + 1);
    line.extend(batch.lines());
    line.push('\n');
    Some(line.into_bytes())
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
    fn writes_any_batch_as_one_line_with_the_same_meaning() {
        let mut random = Random(0x9e37_79b9_7f4a_7c15);
        for _ in 0..2000 {
            let batch = random.value(5);
            let compact = batch.to_string();
            let expected = format!("{compact}\n").into_bytes();
            assert_eq!(line_of(compact.as_bytes()), Some(expected));
            let spaced = serde_json::to_string_pretty(&batch).unwrap();
            for spaced in [spaced.replace('\n', "\r\n"), spaced] {
                let line = String::from_utf8(line_of(spaced.as_bytes()).unwrap()).unwrap();
                assert_eq!(line.find(['\n', '\r']), Some(line.len() - 1));
                assert_eq!(
                    serde_json::from_str::<Value>(&line).unwrap(),
                    serde_json::from_str::<Value>(&spaced).unwrap()
                );
            }
        }
    }

    #[test]
    fn keeps_what_the_screen_wrote() {
        for text in [
            r#"{"b":94.97192655214913,"a":1E3,"b":[ ]}"#,
            r#"["cut \ud83d","\u3042"]"#,
        ] {
            assert_eq!(
                line_of(text.as_bytes()),
                Some(format!("{text}\n").into_bytes())
            );
        }
    }

    #[test]
    fn refuses_what_is_not_json() {
        for text in ["", "not json", "{} {}", "[1,]", "[\"a\nb\"]"] {
            assert_eq!(line_of(text.as_bytes()), None, "{text}");
        }
        assert_eq!(line_of(b"[\"\xff\"]"), None);
    }
}
