import { Schema } from "effect";

/**
 * Lowest total a sample point may hold, so the generated Rust carries a lower-bound check.
 * @hime5 node-repo.test.effect2rs-conformance.minimum-total
 */
const MINIMUM = 0;

/** Kebab-case literals that the Rust translation must turn into enum variants. */
const Kind = Schema.Literals(["first-kind", "second-kind"]).annotate({
  identifier: "Kind",
});

/** Literals mixing dashes, underscores and plain words to test how variant names are derived. */
const Mixed = Schema.Literals(["a-b", "c_d", "plain"]).annotate({ identifier: "Mixed" });

/** Screaming-case literals to test variant naming from upper-case words. */
const Level = Schema.Literals(["LOW", "VERY_HIGH"]).annotate({ identifier: "Level" });

/** Branded string identifier to test how a brand becomes a Rust newtype. */
const UserId = Schema.String.pipe(Schema.brand("UserId")).annotate({ identifier: "UserId" });

/** Named integer to test how an annotated primitive becomes a Rust type alias. */
const Timestamp = Schema.Int.annotate({ identifier: "Timestamp" });

/** Tagged union covering a number field, a nested literal, a named primitive and an empty case. */
const Shape = Schema.Union([
  Schema.TaggedStruct("Circle", { radius: Schema.Finite }),
  Schema.TaggedStruct("Label", { textValue: Schema.String, level: Level }),
  Schema.TaggedStruct("Stamped", { at: Timestamp }),
  Schema.TaggedStruct("Empty", {}),
]).annotate({ identifier: "Shape" });

/** Recursive node with a label and child nodes, typing the self-referencing schema. */
interface TreeType {
  readonly label: string;
  readonly children: readonly TreeType[];
}

/** Recursive schema to test how a suspended self reference translates to Rust. */
const Tree = Schema.Struct({
  label: Schema.String,
  children: Schema.Array(Schema.suspend((): Schema.Codec<TreeType> => Tree)),
}).annotate({ identifier: "Tree" });

/**
 * Literals that collide with Rust keywords, start with a digit, hold spaces or non-ASCII letters,
 * to test identifier escaping.
 */
const Awkward = Schema.Literals([
  "self",
  "Self",
  "1x",
  "with space",
  "ä",
  "crate",
  "type",
]).annotate({ identifier: "Awkward" });

/** Struct whose keys are Rust keywords, digits, dashes or non-ASCII, to test field renaming. */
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

/** Union whose tags and fields are Rust keywords differing only in case. */
const Odd = Schema.Union([
  Schema.TaggedStruct("self", {}),
  Schema.TaggedStruct("Self", { self: Schema.String }),
]).annotate({ identifier: "Odd" });

/**
 * Struct covering every field form the translation supports: integer checks, nullables, optionals,
 * records, tuples, unknowns, brands and dates.
 */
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
}).annotate({ identifier: "Point" });

/** Collection of every conformance schema, decoded from the values the Rust side round-trips. */
export const Samples = Schema.Struct({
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

/**
 * Module of constants and schemas that the effect2rs conformance test translates to Rust and
 * compares.
 * @hime5 node-repo.test.effect2rs-conformance.module
 */
export const conformance = {
  CONFORMANCE_ORIGIN: "https://example.test",
  retryCount: 3,
  strict: true,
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
  Point,
  Samples,
};
