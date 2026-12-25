import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import type { UnsupportedSchema } from "#/refuse-schema/index.ts";

import { rustSource } from "./rust-source.ts";

type Definitions = Parameters<typeof rustSource>[1];

/** @hime5 tarquelo.test.rust.header */
const HEADER = "// test";

const rustWith =
  (derive: readonly string[]) =>
  (
    types: Definitions["types"],
    constants: Definitions["constants"] = {},
  ): Effect.Effect<string, UnsupportedSchema> =>
    rustSource(HEADER, { types, constants, derive }).pipe(Effect.map(({ source }) => source));

const rust = rustWith([]);

/** @hime5 tarquelo.test.rust.minimum */
const MINIMUM = 0;

it.effect("a struct renames camelCase keys and keeps keyword fields valid", () =>
  Effect.gen(function* body() {
    const Point = Schema.Struct({
      updatedAt: Schema.Int,
      type: Schema.String,
      URL: Schema.String,
    }).annotate({ identifier: "Point" });
    const source = yield* rust({ Point });

    expect(source).toContain(`#[serde(rename_all = "camelCase")]
pub struct Point {
    pub updated_at: i64,
    pub r#type: String,
    #[serde(rename = "URL")]
    pub url: String,
}`);
  }),
);

it.effect("integer checks pick the narrowest Rust integer and plain numbers become f64", () =>
  Effect.gen(function* body() {
    const Sizes = Schema.Struct({
      count: Schema.Finite.check(Schema.isUint32()),
      offset: Schema.Finite.check(Schema.isInt32()),
      total: Schema.Int.check(Schema.isGreaterThanOrEqualTo(MINIMUM)),
      ratio: Schema.Finite,
    }).annotate({ identifier: "Sizes" });
    const source = yield* rust({ Sizes });

    expect(source).toContain("pub count: u32,");
    expect(source).toContain("pub offset: i32,");
    expect(source).toContain("pub total: u64,");
    expect(source).toContain("pub ratio: f64,");
    expect(source).toContain("#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]");
  }),
);

it.effect("null becomes Option and a missing key is skipped when serializing", () =>
  Effect.gen(function* body() {
    const Draft = Schema.Struct({
      title: Schema.NullOr(Schema.String),
      note: Schema.optionalKey(Schema.String),
      tags: Schema.String.pipe(Schema.Array, Schema.optional),
    }).annotate({ identifier: "Draft" });
    const source = yield* rust({ Draft });

    expect(source).toContain(`pub struct Draft {
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tags: Option<Vec<String>>,
}`);
  }),
);

it.effect("a key that may be missing or null keeps the two apart", () =>
  Effect.gen(function* body() {
    const Name = Schema.NullOr(Schema.String).annotate({ identifier: "Name" });
    const Patch = Schema.Struct({
      title: Schema.String.pipe(Schema.NullOr, Schema.optionalKey),
      extra: Schema.optionalKey(Schema.Unknown),
      name: Schema.optionalKey(Name),
      note: Schema.UndefinedOr(Schema.String),
    }).annotate({ identifier: "Patch" });
    const source = yield* rust({ Name, Patch });

    expect(source).toContain("\n\n#![allow(clippy::option_option)]\n\nuse ");
    expect(source).toContain(`pub struct Patch {
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub title: Option<Option<String>>,`);
    expect(source).toContain("pub extra: Option<serde_json::Value>,");
    expect(source).toContain("pub name: Option<Name>,\n    pub note: Option<String>,\n}");
    expect(source).toContain("fn present<'de, D, T>(deserializer: D)");
  }),
);

it.effect("string literals become an enum with the serde rule that reproduces them", () =>
  Effect.gen(function* body() {
    const Reaction = Schema.Literals(["draft-accepted", "remark-dismissed"]);
    const Mixed = Schema.Literals(["a-b", "c_d"]);
    const source = yield* rust({ Reaction, Mixed });

    expect(source).toContain(`#[serde(rename_all = "kebab-case")]
pub enum Reaction {
    DraftAccepted,
    RemarkDismissed,
}`);
    expect(source).toContain(`pub enum Mixed {
    #[serde(rename = "a-b")]
    AB,
    #[serde(rename = "c_d")]
    CD,
}`);
    expect(source).toContain(`"draft-accepted" => Some(Self::DraftAccepted),`);
    expect(source).toContain(`Self::RemarkDismissed => "remark-dismissed",`);
  }),
);

it.effect("a union of structs sharing a literal key becomes an internally tagged enum", () =>
  Effect.gen(function* body() {
    const Shape = Schema.Union([
      Schema.TaggedStruct("Circle", { radius: Schema.Finite }),
      Schema.TaggedStruct("Label", { textValue: Schema.String }),
      Schema.TaggedStruct("Empty", {}),
    ]).annotate({ identifier: "Shape" });
    const source = yield* rust({ Shape });

    expect(source).toContain(`#[serde(tag = "_tag")]
pub enum Shape {
    Circle {
        radius: f64,
    },
    #[serde(rename_all = "camelCase")]
    Label {
        text_value: String,
    },
    Empty,
}`);
  }),
);

it.effect("references to named schemas, records, and tuples keep their names", () =>
  Effect.gen(function* body() {
    const Kind = Schema.Literals(["a", "b"]).annotate({ identifier: "Kind" });
    const Bag = Schema.Struct({
      byKind: Schema.Record(Schema.String, Kind),
      pair: Schema.Tuple([Schema.String, Schema.Boolean]),
      extra: Schema.Unknown,
    });
    const source = yield* rust({ Bag });

    expect(source).toContain("use std::collections::BTreeMap;");
    expect(source).toContain("pub by_kind: BTreeMap<String, Kind>,");
    expect(source).toContain("pub pair: (String, bool),");
    expect(source).toContain("pub extra: serde_json::Value,");
    expect(source).toContain("pub enum Kind {");
  }),
);

it.effect("the wire form of a transformation is generated", () =>
  Effect.gen(function* body() {
    const Stamp = Schema.Struct({ at: Schema.DateTimeUtcFromString }).annotate({
      identifier: "Stamp",
    });
    const source = yield* rust({ Stamp });

    expect(source).toContain("pub at: String,");
  }),
);

it.effect("an identified primitive becomes a type alias and unnamed primitives are skipped", () =>
  Effect.gen(function* body() {
    const UserId = Schema.String.pipe(Schema.brand("UserId")).annotate({ identifier: "UserId" });
    const Plain = Schema.String;
    const User = Schema.Struct({ id: UserId, name: Plain });
    const source = yield* rust({ UserId, Plain, User });

    expect(source).toContain("pub type UserId = String;");
    expect(source).toContain("pub id: UserId,");
    expect(source).not.toContain("Plain");
  }),
);

it.effect("specta gets a number override for 64-bit integers", () =>
  Effect.gen(function* body() {
    const Clock = Schema.Struct({ at: Schema.Int, maybe: Schema.NullOr(Schema.Int) });
    const source = yield* rustWith(["specta::Type"])({ Clock });

    expect(source).toContain("use specta::Type;");
    expect(source).toContain(`    #[specta(type = specta_typescript::Number)]
    pub at: i64,`);
    expect(source).toContain(`    #[specta(type = Option<specta_typescript::Number>)]
    pub maybe: Option<i64>,`);
  }),
);

it.effect("plain values become constants", () =>
  Effect.gen(function* body() {
    const source = yield* rust(
      {},
      { SYNC_ORIGIN: 'https://a "b"', retryCount: 3, enabled: true, ratio: 0.5 },
    );

    expect(source).toBe(
      `// test

pub const SYNC_ORIGIN: &str = "https://a \\"b\\"";
pub const RETRY_COUNT: i64 = 3;
pub const ENABLED: bool = true;
pub const RATIO: f64 = 0.5;
`,
    );
  }),
);
