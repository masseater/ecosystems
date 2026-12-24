import { expect, it } from "@effect/vitest";
import { Effect, Record, Schema } from "effect";

import { rustSource } from "./rust-source.ts";

type Definitions = Parameters<typeof rustSource>[1];

/** @hime5 tarquelo.test.rust-uncompilable.refusal */
type Refusal = Readonly<{ definitions: Definitions; path: string; reason: string }>;

/** @hime5 tarquelo.test.uncompilable.nested-type */
type NestedType = readonly NestedType[];

/** @hime5 tarquelo.test.rust-uncompilable.nested */
const Nested = Schema.Array(Schema.suspend((): Schema.Codec<NestedType> => Nested)).annotate({
  identifier: "Nested",
});

/** @hime5 tarquelo.test.rust-uncompilable.line */
const Line = Schema.Struct({ kind: Schema.optionalKey(Schema.Literal("line")) });

/** @hime5 tarquelo.test.rust-uncompilable.numbered */
const Numbered = Schema.Struct({ byRow: Schema.Record(Schema.Int, Schema.String) }).annotate({
  identifier: "Numbered",
});

const named = (identifier: string): Definitions => ({
  types: { Entry: Schema.Struct({ text: Schema.String }).annotate({ identifier }) },
});

/** @hime5 tarquelo.test.rust-uncompilable.name-reason */
const NAME = "the identifier is not a name that a type can have in the generated Rust";

/** @hime5 tarquelo.test.rust-uncompilable.refusals */
const refusals: Readonly<Record<string, Refusal>> = {
  "an optional tuple element": {
    definitions: {
      types: {
        Pair: Schema.Tuple([Schema.String, Schema.optionalKey(Schema.String)]),
      },
    },
    path: "Pair",
    reason: "only arrays and tuples of a fixed length are supported",
  },
  "a struct with a record in it": {
    definitions: {
      types: {
        Open: Schema.StructWithRest(Schema.Struct({ id: Schema.String }), [
          Schema.Record(Schema.String, Schema.String),
        ]),
      },
    },
    path: "Open",
    reason: "a struct with a record in it, or two records in one, has no Rust type",
  },
  "a tag that can be missing": {
    definitions: {
      types: {
        Shape: Schema.Union([Schema.Struct({ kind: Schema.Literal("dot") }), Line]),
      },
    },
    path: "Shape",
    reason:
      "only an identified union of string literals, or of structs sharing a literal tag, becomes a Rust enum",
  },
  "a list of itself": {
    definitions: { types: { Nested } },
    path: "Nested",
    reason: "a recursive type needs a struct or a tagged union in the circle",
  },
  "a record keyed by fractions": {
    definitions: { types: { Rates: Schema.Record(Schema.Finite, Schema.String) } },
    path: "Rates",
    reason: "the keys of a record must be strings or whole numbers",
  },
  "a record keyed by whole numbers inside a tagged union": {
    definitions: {
      types: {
        Event: Schema.Union([
          Schema.TaggedStruct("Moved", { rows: Numbered }),
          Schema.TaggedStruct("Closed", {}),
        ]),
      },
    },
    path: "Event",
    reason: "serde cannot read a record with number keys inside a tagged union",
  },
  "a name with a hyphen": {
    definitions: named("chat-message"),
    path: "chat-message",
    reason: NAME,
  },
  "a keyword": { definitions: named("override"), path: "override", reason: NAME },
  "a name that the generated code uses": {
    definitions: named("Option"),
    path: "Option",
    reason: NAME,
  },
  "the name of an added derive": {
    definitions: { ...named("Type"), derive: ["specta::Type"] },
    path: "Type",
    reason: NAME,
  },
  "two constants that become one": {
    definitions: { types: {}, constants: { retryCount: 1, RETRY_COUNT: 2 } },
    path: "RETRY_COUNT",
    reason: "another constant becomes the same Rust constant",
  },
  "a constant without a letter": {
    definitions: { types: {}, constants: { "...": 1 } },
    path: "...",
    reason: "the name does not become a Rust constant",
  },
  "a constant that is not a number": {
    definitions: { types: {}, constants: { limit: Number.POSITIVE_INFINITY } },
    path: "limit",
    reason: "NaN and the infinities have no literal",
  },
};

it.effect.each(Record.toEntries(refusals))("%s is refused", ([, { definitions, path, reason }]) =>
  Effect.gen(function* body() {
    const refused = yield* Effect.flip(rustSource("// test", definitions));

    expect(refused).toMatchObject({ path, reason });
  }),
);

it.effect("structs that hold each other are compared without Eq when one holds a fraction", () =>
  Effect.gen(function* body() {
    interface TrunkType {
      readonly leaf?: Readonly<{ parent?: TrunkType }>;
      readonly height: number;
    }
    const Trunk = Schema.Struct({
      leaf: Schema.Struct({
        parent: Schema.suspend((): Schema.Codec<TrunkType> => Trunk).pipe(Schema.optionalKey),
      }).pipe(Schema.annotate({ identifier: "Leaf" }), Schema.optionalKey),
      height: Schema.Finite,
    }).annotate({ identifier: "Trunk" });
    const { source } = yield* rustSource("// test", { types: { Trunk } });

    expect(source).toContain("pub struct Leaf {");
    expect(source).not.toMatch(/\bEq\b/u);
  }),
);

it.effect("whole numbers beyond i64 and every line break in a description still compile", () =>
  Effect.gen(function* body() {
    const Note = Schema.Struct({ text: Schema.String }).annotate({
      identifier: "Note",
      description: "First.\r\nSecond.\rThird.",
    });
    const { source } = yield* rustSource("// test", {
      types: { Note },
      constants: { atoms: 6.022e23 },
    });

    expect(source).toContain("/// First.\n/// Second.\n/// Third.\n");
    expect(source).toContain("pub const ATOMS: f64 = 6.022e+23;");
  }),
);
