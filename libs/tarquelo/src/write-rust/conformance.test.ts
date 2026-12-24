import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import {
  Array as Arr,
  Effect,
  Exit,
  FileSystem,
  Match,
  Option,
  Record,
  Schema,
  Stream,
  pipe,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { rustSource } from "./rust-source.ts";

/** @hime5 tarquelo.test.rust-conformance.minimum-total */
const MINIMUM = 0;

/** @hime5 tarquelo.test.rust-conformance.kind */
const Kind = Schema.Literals(["first-kind", "second-kind"]).annotate({
  identifier: "Kind",
});

/** @hime5 tarquelo.test.rust-conformance.mixed */
const Mixed = Schema.Literals(["a-b", "c_d", "plain"]).annotate({ identifier: "Mixed" });

/** @hime5 tarquelo.test.rust-conformance.level */
const Level = Schema.Literals(["LOW", "VERY_HIGH"]).annotate({ identifier: "Level" });

/** @hime5 tarquelo.test.rust-conformance.user-id */
const UserId = Schema.String.pipe(Schema.brand("UserId")).annotate({ identifier: "UserId" });

/** @hime5 tarquelo.test.rust-conformance.timestamp */
const Timestamp = Schema.Int.annotate({ identifier: "Timestamp" });

/** @hime5 tarquelo.test.rust-conformance.renamed */
const Renamed = Schema.TaggedStruct("Renamed", {
  title: Schema.String.pipe(Schema.NullOr, Schema.optionalKey),
});

/** @hime5 tarquelo.test.rust-conformance.shape */
const Shape = Schema.Union([
  Schema.TaggedStruct("Circle", { radius: Schema.Finite }),
  Schema.TaggedStruct("Label", { textValue: Schema.String, level: Level }),
  Schema.TaggedStruct("Stamped", { at: Timestamp }),
  Schema.TaggedStruct("Empty", {}),
  Renamed,
]).annotate({ identifier: "Shape" });

/** @hime5 tarquelo.test.rust-conformance.tree-type */
interface TreeType {
  readonly label: string;
  readonly children: readonly TreeType[];
}

/** @hime5 tarquelo.test.rust-conformance.tree */
const Tree = Schema.Struct({
  label: Schema.String,
  children: Schema.Array(Schema.suspend((): Schema.Codec<TreeType> => Tree)),
}).annotate({ identifier: "Tree" });

/** @hime5 tarquelo.test.rust-conformance.awkward */
const Awkward = Schema.Literals([
  "self",
  "Self",
  "1x",
  "with space",
  "ä",
  "crate",
  "type",
]).annotate({ identifier: "Awkward" });

/** @hime5 tarquelo.test.rust-conformance.keys */
const Keys = Schema.Struct({
  "1st": Schema.String,
  self: Schema.String,
  Self: Schema.String,
  "with-dash": Schema.String,
  über: Schema.String,
  "-ü": Schema.String,
  _private: Schema.String,
  crate: Schema.String,
  type: Schema.String,
  super: Schema.String,
}).annotate({ identifier: "Keys" });

/** @hime5 tarquelo.test.rust-conformance.odd */
const Odd = Schema.Union([
  Schema.TaggedStruct("self", {}),
  Schema.TaggedStruct("Self", { self: Schema.String }),
]).annotate({ identifier: "Odd" });

/** @hime5 tarquelo.test.rust-conformance.nickname */
const Nickname = Schema.String.pipe(Schema.NullOr).annotate({ identifier: "Nickname" });

/** @hime5 tarquelo.test.rust-conformance.point */
const Point = Schema.Struct({
  updatedAt: Schema.Int,
  type: Schema.String,
  URL: Schema.String,
  count: Schema.Finite.check(Schema.isUint32()),
  offset: Schema.Finite.check(Schema.isInt32()),
  total: Schema.Int.check(Schema.isGreaterThanOrEqualTo(MINIMUM)),
  ratio: Schema.Finite,
  title: Schema.NullOr(Schema.String),
  note: Schema.optionalKey(Schema.String),
  tags: Schema.String.pipe(Schema.Array, Schema.optional),
  byKind: Schema.Record(Schema.String, Kind),
  pair: Schema.Tuple([Schema.String, Schema.Boolean]),
  extra: Schema.Unknown,
  shape: Shape,
  owner: UserId,
  seen: Timestamp,
  at: Schema.DateTimeUtcFromString,
  maybeKind: Schema.NullOr(Kind),
  cleared: Schema.String.pipe(Schema.NullOr, Schema.optionalKey),
  loose: Schema.optionalKey(Schema.Unknown),
  nickname: Schema.optionalKey(Nickname),
}).annotate({ identifier: "Point" });

/** @hime5 tarquelo.test.conformance.owner-type */
interface OwnerType {
  readonly owned?: Readonly<{ owner?: OwnerType }>;
  readonly share: number;
}

/** @hime5 tarquelo.test.rust-conformance.owner */
const Owner = Schema.Struct({
  owned: Schema.Struct({
    owner: Schema.suspend((): Schema.Codec<OwnerType> => Owner).pipe(Schema.optionalKey),
  }).pipe(Schema.annotate({ identifier: "Owned" }), Schema.optionalKey),
  share: Schema.Finite,
}).annotate({ identifier: "Owner" });

/** @hime5 tarquelo.test.rust-conformance.samples-schema */
const Samples = Schema.Struct({
  points: Schema.Array(Point),
  shapes: Schema.Array(Shape),
  trees: Schema.Array(Tree),
  kinds: Schema.Array(Kind),
  mixed: Schema.Array(Mixed),
  levels: Schema.Array(Level),
  awkward: Schema.Array(Awkward),
  keys: Schema.Array(Keys),
  odd: Schema.Array(Odd),
}).annotate({ identifier: "Samples" });

/** @hime5 tarquelo.test.rust-conformance.module */
const conformance = {
  Kind,
  Mixed,
  Level,
  UserId,
  Timestamp,
  Shape,
  Tree,
  Awkward,
  Keys,
  Odd,
  Nickname,
  Point,
  Owner,
  Samples,
};

/** @hime5 tarquelo.test.rust-conformance.constants */
const CONSTANTS = {
  CONFORMANCE_ORIGIN: "https://example.test",
  retryCount: 3,
  strict: true,
} as const;

/** @hime5 tarquelo.test.rust-conformance.header */
const HEADER = "// @generated by libs/tarquelo/src/write-rust/conformance.test.ts. Do not edit.";

/** @hime5 tarquelo.test.rust-conformance.samples */
const SAMPLES = new URL("../../conformance/samples.json", import.meta.url);

/** @hime5 tarquelo.test.rust-conformance.invalid */
const Invalid = Schema.Struct({
  reason: Schema.String,
  set: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  remove: Schema.optionalKey(Schema.String),
});

/** @hime5 tarquelo.test.rust-conformance.fixture-schema */
const Fixture = Schema.fromJsonString(
  Schema.Struct({ valid: Schema.toEncoded(Samples), invalid: Schema.Array(Invalid) }),
);

type Encoded = typeof Samples.Encoded;

/** @hime5 tarquelo.test.rust-conformance.first */
const FIRST = 0;

const decodeSamples = Schema.decodeUnknownExit(Samples);

/** @hime5 tarquelo.test.rust-conformance.fixture */
const fixture = Effect.gen(function* fixture() {
  const fileSystem = yield* FileSystem.FileSystem;
  const text = yield* fileSystem.readFileString(SAMPLES.pathname);
  return yield* Schema.decodeEffect(Fixture)(text);
});

const withoutKey =
  (remove: string | undefined) =>
  (point: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> =>
    pipe(
      Option.fromNullishOr(remove),
      Option.match({
        onNone: () => point,
        onSome: (key) => pipe(point, Record.remove(key)),
      }),
    );

const mutated =
  (valid: Encoded) =>
  ({ set, remove }: typeof Invalid.Type): unknown => {
    const points = pipe(
      valid.points,
      Arr.map((point, index) =>
        Match.value(index).pipe(
          Match.when(FIRST, () => withoutKey(remove)({ ...point, ...set })),
          Match.orElse(() => point),
        ),
      ),
    );
    return { ...valid, points };
  };

layer(nodeServices)("conformance", (it) => {
  it.effect("the conformance crate compiles the Rust generated from the fixture schemas", () =>
    Effect.gen(function* body() {
      const { source } = yield* rustSource(HEADER, {
        types: conformance,
        constants: CONSTANTS,
        derive: ["specta::Type", "schemars::JsonSchema"],
      });
      yield* Effect.promise(() =>
        expect(source).toMatchFileSnapshot("../../conformance/src/protocol.rs"),
      );
    }),
  );

  it.effect("Effect Schema accepts the samples that the Rust side round-trips", () =>
    Effect.gen(function* body() {
      const { valid } = yield* fixture;

      expect(Exit.isSuccess(decodeSamples(valid))).toBe(true);
    }),
  );

  it.effect("Effect Schema rejects every sample that the Rust side must reject", () =>
    Effect.gen(function* body() {
      const { valid, invalid } = yield* fixture;
      const accepted = pipe(
        invalid,
        Arr.filter((sample) => Exit.isSuccess(decodeSamples(mutated(valid)(sample)))),
        Arr.map(({ reason }) => reason),
      );

      expect(accepted).toStrictEqual([]);
    }),
  );
});

/** @hime5 tarquelo.test.rust-formatting.rustfmt-timeout */
const RUSTFMT_TIMEOUT = 60_000;

/** @hime5 tarquelo.test.rust-formatting.rustfmt-arguments */
const RUSTFMT = ["--edition", "2024", "--emit", "stdout", "--quiet"];

const rustfmt = Effect.fn(function* rustfmt(source: string) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const stdin = Stream.succeed(new TextEncoder().encode(source));
  return yield* spawner.string(ChildProcess.make("rustfmt", RUSTFMT, { stdin }));
});

/** @hime5 tarquelo.test.rust-formatting.short */
const Short = Schema.Union([
  Schema.TaggedStruct("Unit", {}),
  Schema.TaggedStruct("Point", { x: Schema.Finite, y: Schema.Finite }),
]).annotate({ identifier: "Short" });

/** @hime5 tarquelo.test.rust-formatting.forced */
const Forced = Schema.Union([
  Schema.TaggedStruct("Point", { x: Schema.Finite }),
  Schema.TaggedStruct("Wide", {
    aVeryLongFieldName: Schema.String,
    anotherLongFieldName: Schema.String,
  }),
]).annotate({ identifier: "Forced" });

/** @hime5 tarquelo.test.rust-formatting.attributed */
const Attributed = Schema.Union([
  Schema.TaggedStruct("self", {}),
  Schema.TaggedStruct("Self", { note: Schema.String }),
]).annotate({ identifier: "Attributed" });

/** @hime5 tarquelo.test.rust-formatting.documented */
const Documented = Schema.Union([
  Schema.TaggedStruct("Plain", { x: Schema.Finite }),
  Schema.TaggedStruct("Noted", {
    x: Schema.Finite.annotate({ description: "A coordinate.\nSecond line." }),
  }).annotate({ description: "A noted variant." }),
]).annotate({ identifier: "Documented", description: "Variants with docs." });

/** @hime5 tarquelo.test.rust-formatting.widened */
const Widened = Schema.Union([
  Schema.TaggedStruct("At", { at: Schema.Int }),
  Schema.TaggedStruct("Free", { value: Schema.Unknown }),
]).annotate({ identifier: "Widened" });

/** @hime5 tarquelo.test.rust-formatting.exactly */
const Exactly = Schema.Union([
  Schema.TaggedStruct("Fits", { aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa: Schema.Boolean }),
  Schema.TaggedStruct("Overflows", { aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa: Schema.Boolean }),
  Schema.TaggedStruct("Empty", {}),
]).annotate({ identifier: "Exactly" });

/** @hime5 tarquelo.test.rust-formatting.cases */
const cases = {
  conformance,
  short: { Short },
  forced: { Forced },
  attributed: { Attributed },
  documented: { Documented },
  widened: { Widened },
  exactly: { Exactly },
};

layer(nodeServices)("rustfmt", (it) => {
  it.effect.each(Record.toEntries(cases))(
    "%s is already formatted the way rustfmt formats it",
    ([, types]) =>
      Effect.gen(function* body() {
        const { source: plain } = yield* rustSource("// test", { types, constants: CONSTANTS });
        const { source: specta } = yield* rustSource("// test", {
          types,
          constants: CONSTANTS,
          derive: ["specta::Type", "schemars::JsonSchema"],
        });
        const formattedPlain = yield* rustfmt(plain);
        const formattedSpecta = yield* rustfmt(specta);

        expect(formattedPlain).toBe(plain);
        expect(formattedSpecta).toBe(specta);
      }),
    RUSTFMT_TIMEOUT,
  );
});
