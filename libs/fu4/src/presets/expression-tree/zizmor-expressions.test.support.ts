import { isDeepStrictEqual } from "node:util";

import { Array as Arr, Option, Record as Rec, Schema, pipe } from "effect";

import type {
  BinaryOp,
  Evaluation,
  Expr,
  FunctionName,
  Literal,
  Spanned,
} from "#/presets/expression-tree/types.ts";

/**
 * Recorded spellings of non-finite numbers mapped to their values, since JSON cannot hold them.
 * @hime5 fu4.test.zizmor-expressions.special-numbers
 */
const SPECIALS: Readonly<Record<string, number>> = {
  NaN: Number.NaN,
  inf: Infinity,
  "-inf": -Infinity,
};

/**
 * Every function name an expression call may use, so recorded call nodes decode only with known
 * names.
 * @hime5 fu4.test.zizmor-expressions.functions
 */
const FUNCTIONS: readonly FunctionName[] = [
  "contains",
  "startswith",
  "endswith",
  "format",
  "join",
  "tojson",
  "fromjson",
  "hashfiles",
  "case",
  "success",
  "always",
  "cancelled",
  "failure",
];

/**
 * Every binary operator a recorded expression may use.
 * @hime5 fu4.test.zizmor-expressions.binary-operators
 */
const OPS: readonly BinaryOp[] = ["and", "or", "eq", "neq", "gt", "ge", "lt", "le"];

/**
 * A value as zizmor recorded it in JSON, with non-finite numbers spelled as text and objects as
 * entry lists.
 */
export type RecordedEvaluation =
  | { readonly type: "string"; readonly value: string }
  | { readonly type: "number"; readonly value: number }
  | { readonly type: "number"; readonly special: string }
  | { readonly type: "boolean"; readonly value: boolean }
  | { readonly type: "null" }
  | { readonly type: "array"; readonly items: readonly RecordedEvaluation[] }
  | {
      readonly type: "object";
      readonly entries: readonly (readonly [string, RecordedEvaluation])[];
    };

/**
 * Deferred reference to the recursive value schema so nested arrays and objects can refer back to
 * it.
 */
type LazyEvaluation = () => Schema.Codec<RecordedEvaluation>;

/** Schema of a recorded array whose elements are recorded values. */
const itemsMember = (lazy: LazyEvaluation): Schema.Codec<RecordedEvaluation> =>
  Schema.Struct({ type: Schema.Literal("array"), items: Schema.Array(Schema.suspend(lazy)) });

/** Schema of one key and recorded value pair of a recorded object. */
const entryOf = (lazy: LazyEvaluation): Schema.Codec<readonly [string, RecordedEvaluation]> =>
  Schema.Tuple([Schema.String, Schema.suspend(lazy)]);

/** Schema of a recorded object written as a list of key and value pairs. */
const entriesMember = (lazy: LazyEvaluation): Schema.Codec<RecordedEvaluation> =>
  Schema.Struct({ type: Schema.Literal("object"), entries: Schema.Array(entryOf(lazy)) });

/** Decodes any value zizmor recorded, including nested arrays and objects. */
const EvaluationSchema: Schema.Codec<RecordedEvaluation> = Schema.Union([
  Schema.Struct({ type: Schema.Literal("string"), value: Schema.String }),
  Schema.Struct({ type: Schema.Literal("number"), value: Schema.Finite }),
  Schema.Struct({ type: Schema.Literal("number"), special: Schema.String }),
  Schema.Struct({ type: Schema.Literal("boolean"), value: Schema.Boolean }),
  Schema.Struct({ type: Schema.Literal("null") }),
  itemsMember(() => EvaluationSchema),
  entriesMember(() => EvaluationSchema),
]);

/** Decodes a literal node of a recorded expression tree. */
const LiteralSchema: Schema.Codec<Literal> = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("number"), value: Schema.Finite }),
  Schema.Struct({ kind: Schema.Literal("string"), value: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("boolean"), value: Schema.Boolean }),
  Schema.Struct({ kind: Schema.Literal("null") }),
]);

/** Decodes the source span and raw text recorded for a subexpression. */
const OriginSchema = Schema.Struct({ start: Schema.Int, end: Schema.Int, raw: Schema.String });

/** Deferred reference to the recursive expression schema so nested nodes can refer back to it. */
type LazyExpr = () => Schema.Codec<Expr>;

/** Schema of a subexpression together with its source span. */
const spannedOf = (lazy: LazyExpr): Schema.Codec<Spanned> =>
  Schema.Struct({ origin: OriginSchema, expr: Schema.suspend(lazy) });

/** Schema of a function call node with its arguments. */
const callMember = (lazy: LazyExpr): Schema.Codec<Expr> =>
  Schema.Struct({
    type: Schema.Literal("call"),
    func: Schema.Literals(FUNCTIONS),
    args: Schema.Array(spannedOf(lazy)),
  });

/** Schema of an index or negation node wrapping one subexpression. */
const innerMember =
  (type: "index" | "not") =>
  (lazy: LazyExpr): Schema.Codec<Expr> =>
    Schema.Struct({ type: Schema.Literal(type), inner: spannedOf(lazy) });

/** Schema of a context access node built from its path parts. */
const partsMember = (lazy: LazyExpr): Schema.Codec<Expr> =>
  Schema.Struct({ type: Schema.Literal("context"), parts: Schema.Array(spannedOf(lazy)) });

/** Schema of a node joining two subexpressions with an operator. */
const binaryMember = (lazy: LazyExpr): Schema.Codec<Expr> =>
  Schema.Struct({
    type: Schema.Literal("binary"),
    lhs: spannedOf(lazy),
    op: Schema.Literals(OPS),
    rhs: spannedOf(lazy),
  });

/** Decodes a whole recorded expression tree of any node kind. */
const ExprSchema: Schema.Codec<Expr> = Schema.Union([
  Schema.Struct({ type: Schema.Literal("literal"), literal: LiteralSchema }),
  Schema.Struct({ type: Schema.Literal("star") }),
  Schema.Struct({ type: Schema.Literal("identifier"), name: Schema.String }),
  callMember(() => ExprSchema),
  innerMember("index")(() => ExprSchema),
  innerMember("not")(() => ExprSchema),
  partsMember(() => ExprSchema),
  binaryMember(() => ExprSchema),
]);

/**
 * Decodes one recorded parse case: its source, an error or the tree and analyses zizmor derived
 * from it.
 */
const ParseSchema = Schema.Struct({
  id: Schema.String,
  src: Schema.String,
  error: Schema.optionalKey(Schema.String),
  ast: Schema.optionalKey(Schema.Unknown),
  consteval: Schema.optionalKey(Schema.Unknown),
  contexts: Schema.optionalKey(Schema.Unknown),
  dataflowContexts: Schema.optionalKey(Schema.Unknown),
  leafExpressions: Schema.optionalKey(Schema.Unknown),
  computedIndices: Schema.optionalKey(Schema.Unknown),
  constevalSubexprs: Schema.optionalKey(Schema.Unknown),
});

/** Decodes one recorded context-pattern case and whether the context matched. */
const PatternSchema = Schema.Struct({
  id: Schema.String,
  pattern: Schema.String,
  context: Schema.String,
  result: Schema.Boolean,
});

/** Decodes one recorded truthiness case of a value. */
const BooleanSchema = Schema.Struct({
  id: Schema.String,
  value: EvaluationSchema,
  result: Schema.Boolean,
});

/** Decodes one recorded case of converting a value to a number, with the result as text. */
const NumberSchema = Schema.Struct({
  id: Schema.String,
  value: EvaluationSchema,
  result: Schema.String,
});

/** Decodes one recorded case asking whether two expressions are equal up to operand order. */
const CommutativeSchema = Schema.Struct({
  id: Schema.String,
  lhs: ExprSchema,
  rhs: ExprSchema,
  result: Schema.Boolean,
});

/** One recorded parse case after decoding. */
export type ParseCase = typeof ParseSchema.Type;

/** One recorded context-pattern case after decoding. */
export type PatternCase = typeof PatternSchema.Type;

/** One recorded truthiness case after decoding. */
export type BooleanCase = typeof BooleanSchema.Type;

/** One recorded number conversion case after decoding. */
export type NumberCase = typeof NumberSchema.Type;

/** One recorded operand-order equality case after decoding. */
export type CommutativeCase = typeof CommutativeSchema.Type;

/** Decodes the JSON file of all cases recorded from zizmor that the port is compared against. */
export const Recorded = Schema.fromJsonString(
  Schema.Struct({
    parse: Schema.Array(ParseSchema),
    parentOf: Schema.Array(PatternSchema),
    patternMatches: Schema.Array(PatternSchema),
    asBoolean: Schema.Array(BooleanSchema),
    asNumber: Schema.Array(NumberSchema),
    commutative: Schema.Array(CommutativeSchema),
  }),
);

/** What zizmor recorded and what the port computed for one case. */
export interface Outcome {
  readonly id: string;
  readonly want: unknown;
  readonly have: unknown;
}

/**
 * Reads a recorded number, turning the textual spellings of NaN and infinities into their values.
 */
export const specialNumber = (text: string): number =>
  Option.getOrElse(Rec.get(SPECIALS, text), () => Number(text));

/** Turns a recorded value into the evaluation the port produces, rebuilding objects as maps. */
export const evaluationOf = (recorded: RecordedEvaluation): Evaluation => {
  if ("special" in recorded) {
    return { type: "number", value: specialNumber(recorded.special) };
  }
  if (recorded.type === "array") {
    return { type: "array", items: pipe(recorded.items, Arr.map(evaluationOf)) };
  }
  if (recorded.type === "object") {
    const entries = pipe(
      recorded.entries,
      Arr.map(([key, inner]) => [key, evaluationOf(inner)] as const),
    );
    return { type: "object", entries: new Map(entries) };
  }
  return recorded;
};

/** Tells whether the port disagrees with zizmor on a case. */
const differs = (outcome: Outcome): boolean => !isDeepStrictEqual(outcome.want, outcome.have);

/** Splits disagreements into unexpected ones and lists known failures that now pass. */
export const verdictOf =
  (known: readonly string[]) =>
  (outcomes: readonly Outcome[]): { unexpected: readonly Outcome[]; fixed: readonly string[] } => {
    const failing = pipe(outcomes, Arr.filter(differs));
    const failed = (id: string): boolean =>
      pipe(
        failing,
        Arr.some((outcome) => outcome.id === id),
      );
    return {
      unexpected: pipe(
        failing,
        Arr.filter((outcome) => !Arr.contains(known, outcome.id)),
      ),
      fixed: pipe(
        known,
        Arr.filter((id) => !failed(id)),
      ),
    };
  };
