use serde_json::{Map, Value, json};

pub struct Random(u64);

const PIECES: [&str; 16] = [
    "a", "Z", "é", "日本", " ", "/", "..", ".", "%2F", "%zz", "&", "=", "\"", "\\", "\n", "\u{0}",
];

impl Random {
    pub fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }

    pub fn below(&mut self, limit: usize) -> usize {
        (self.next() % limit as u64) as usize
    }

    pub fn pick<T: Copy>(&mut self, from: &[T]) -> T {
        from[self.below(from.len())]
    }

    pub fn bytes(&mut self, most: usize) -> Vec<u8> {
        (0..self.below(most + 1))
            .map(|_| self.next().to_le_bytes()[0])
            .collect()
    }

    pub fn text(&mut self) -> String {
        (0..self.below(6)).map(|_| self.pick(&PIECES)).collect()
    }

    pub fn schema(&mut self, depth: usize) -> Value {
        const KINDS: [&str; 5] = ["string", "integer", "array", "object", "none"];
        const LISTS: [&str; 5] = ["anyOf", "oneOf", "allOf", "enum", "type"];
        const LINKS: [&str; 4] = ["#", "#/$defs/a", "#/properties/key", "#/%zz"];
        match self.below(if depth == 0 { 3 } else { 6 }) {
            0 => json!({ "type": self.pick(&KINDS) }),
            1 => json!({ "$ref": self.pick(&LINKS) }),
            2 => json!({ "const": self.text() }),
            3 | 4 => {
                let items: Vec<Value> =
                    (0..self.below(4)).map(|_| self.schema(depth - 1)).collect();
                Map::from_iter([(self.pick(&LISTS).to_owned(), items.into())]).into()
            }
            _ => json!({
                "$defs": { "a": self.schema(depth - 1) },
                "properties": { "key": self.schema(depth - 1) },
            }),
        }
    }
}

pub fn repeat(mut check: impl FnMut(&mut Random)) {
    for seed in 1..=2_000 {
        check(&mut Random(seed));
    }
}
