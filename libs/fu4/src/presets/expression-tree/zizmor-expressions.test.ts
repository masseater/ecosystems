import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Match,
  Option,
  Order,
  Path,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import type {
  ContextExpr,
  Evaluation,
  Expr,
  Literal,
  Origin,
  Spanned,
} from "#/presets/expression-tree/types.ts";

import { consteval } from "./consteval.ts";
import { asPattern, childOf, matchesPattern, singleTail } from "./context.ts";
import { asBoolean, asNumber } from "./evaluation.ts";
import { parseExpression } from "./parser.ts";
import {
  commutativeMatches,
  computedIndices,
  constevalSubexprs,
  contexts,
  dataflowContexts,
  leafExpressions,
} from "./walk.ts";
import type { ContextAt } from "./walk.ts";
import {
  evaluationOf,
  Recorded,
  specialNumber,
  verdictOf,
} from "./zizmor-expressions.test.support.ts";
import type {
  BooleanCase,
  CommutativeCase,
  NumberCase,
  Outcome,
  ParseCase,
  PatternCase,
} from "./zizmor-expressions.test.support.ts";

/**
 * Gzipped recording of the expressions zizmor's own unit tests evaluate, relative to the test
 * directory.
 * @hime5 fu4.test.zizmor-expressions.fixture-path
 */
const FIXTURE = "fixtures/zizmor/expressions.json.gz";

/**
 * Marker that stands for an expression that did not parse, on both the recorded and the computed
 * side.
 * @hime5 fu4.test.zizmor-expressions.parse-failed
 */
const PARSE_FAILED = "parse failed";

/**
 * Sorts object entries by their key so evaluated objects compare independent of insertion order.
 */
const byKey = Order.mapInput(Order.String, ([key]: readonly [string, unknown]) => key);

/**
 * Number added to results to turn negative zero into zero and the sign threshold for infinities.
 * @hime5 fu4.test.zizmor-expressions.zero
 */
const ZERO = 0;

/** Turns negative zero into plain zero so numbers compare equal to the JSON zizmor recorded. */
const unsigned = (value: number): number => value + ZERO;

/** Names a non-finite number the way the recording spells it: NaN, inf or -inf. */
const specialOf = (value: number): string => {
  if (Number.isNaN(value)) {
    return "NaN";
  }
  if (value > ZERO) {
    return "inf";
  }
  return "-inf";
};

/**
 * Spells a number as the recording does, writing finite values as text and the others by their
 * special name.
 */
const numberKey = (value: number): string => {
  if (Number.isFinite(value)) {
    return String(value);
  }
  return specialOf(value);
};

/**
 * Converts an evaluated value into the JSON shape zizmor recorded, with special numbers named and
 * object entries sorted.
 */
const evaluationJson = (value: Evaluation): unknown => {
  if (value.type === "number" && !Number.isFinite(value.value)) {
    return { type: "number", special: specialOf(value.value) };
  }
  if (value.type === "number") {
    return { type: "number", value: unsigned(value.value) };
  }
  if (value.type === "array") {
    return { type: "array", items: pipe(value.items, Arr.map(evaluationJson)) };
  }
  if (value.type === "object") {
    const entries = pipe(
      [...value.entries],
      Arr.map(([key, inner]) => [key, evaluationJson(inner)] as const),
    );
    return { type: "object", entries: Arr.sort(entries, byKey) };
  }
  return value;
};

/** Keeps only the start, end and raw text of a node's source location for comparison. */
const originJson = ({ start, end, raw }: Origin): unknown => ({ start, end, raw });

/** Gives null for a non-finite literal number, as JSON records it, and the value otherwise. */
const finiteOrNull = (value: number): number | null =>
  Option.getOrNull(Option.liftPredicate(unsigned(value), Number.isFinite));

/** Converts a literal to the recorded JSON, replacing non-finite numbers with null. */
const literalJson = (literal: Literal): unknown => {
  if (literal.kind === "number") {
    return { kind: "number", value: finiteOrNull(literal.value) };
  }
  return literal;
};

/** Converter applied to nested nodes while an expression is turned into JSON. */
type Recur = (spanned: Spanned) => unknown;

/**
 * Converts one expression node into the recorded JSON shape, using the given converter for its
 * children.
 */
const exprJson =
  (recur: Recur) =>
  (expr: Expr): unknown =>
    Match.value(expr).pipe(
      Match.discriminatorsExhaustive("type")({
        literal: ({ literal }) => ({ type: "literal", literal: literalJson(literal) }),
        star: (star) => star,
        identifier: (identifier) => identifier,
        call: ({ func, args }) => ({ type: "call", func, args: pipe(args, Arr.map(recur)) }),
        index: ({ inner }) => ({ type: "index", inner: recur(inner) }),
        context: ({ parts }) => ({ type: "context", parts: pipe(parts, Arr.map(recur)) }),
        binary: ({ lhs, op, rhs }) => ({ type: "binary", lhs: recur(lhs), op, rhs: recur(rhs) }),
        not: ({ inner }) => ({ type: "not", inner: recur(inner) }),
      }),
    );

/** Converts a parsed node with its source location into the recorded JSON tree. */
const spannedJson = (spanned: Spanned): unknown => ({
  origin: originJson(spanned.origin),
  expr: exprJson(spannedJson)(spanned.expr),
});

/**
 * Shows a context access with its location, single tail and pattern form, as the recording stores
 * contexts.
 */
const contextJson = ({ context, spanned }: ContextAt): unknown => ({
  origin: originJson(spanned.origin),
  singleTail: Option.getOrNull(singleTail(context)),
  pattern: Option.getOrNull(asPattern(context)),
});

/** Gives the recorded location JSON of a parsed node. */
const originOf = (spanned: Spanned): unknown => originJson(spanned.origin);

/** Pairs a constant subexpression's location with its evaluated value in recorded form. */
const subexprJson = ([spanned, value]: readonly [Spanned, Evaluation]): unknown => [
  originOf(spanned),
  evaluationJson(value),
];

/**
 * Gathers what zizmor recorded for a parse case, or the failure marker when it expected a parse
 * error.
 */
const recordedOf = (found: ParseCase): unknown => {
  if (Str.isString(found.error)) {
    return PARSE_FAILED;
  }
  return {
    ast: found.ast,
    consteval: found.consteval,
    contexts: found.contexts,
    dataflow: found.dataflowContexts,
    leaves: found.leafExpressions,
    indices: found.computedIndices,
    subexprs: found.constevalSubexprs,
  };
};

/**
 * Computes, for a parsed expression, the tree, constant value, contexts, dataflow, leaves, computed
 * indices and constant subexpressions to compare with zizmor.
 */
const parsedOf = (spanned: Spanned): unknown => ({
  ast: spannedJson(spanned),
  consteval: consteval(spanned.expr).pipe(Option.map(evaluationJson), Option.getOrNull),
  contexts: pipe(contexts(spanned), Arr.map(contextJson)),
  dataflow: pipe(
    dataflowContexts(spanned),
    Arr.map((at) => originOf(at.spanned)),
  ),
  leaves: pipe(leafExpressions(spanned), Arr.map(originOf)),
  indices: pipe(computedIndices(spanned), Arr.map(originOf)),
  subexprs: pipe(constevalSubexprs(spanned), Arr.map(subexprJson)),
});

/** Pairs zizmor's recorded parse result with the one computed by this parser. */
const parseOutcome = (found: ParseCase): Outcome => ({
  id: found.id,
  want: recordedOf(found),
  have: Result.match(parseExpression(found.src), {
    onFailure: () => PARSE_FAILED,
    onSuccess: parsedOf,
  }),
});

/** Tells whether an expression node is a context access such as github.event.name. */
const isContext = (expr: Expr): expr is ContextExpr => expr.type === "context";

/** Parses text and keeps it only when the whole expression is a context access. */
const contextOf = (text: string): Option.Option<ContextExpr> =>
  pipe(
    Result.getSuccess(parseExpression(text)),
    Option.map((spanned) => spanned.expr),
    Option.filter(isContext),
  );

/**
 * Pairs zizmor's recorded answer to a context pattern question with the answer of the given check.
 */
const patternOutcome =
  (check: (pattern: string) => (context: ContextExpr) => boolean) =>
  (found: PatternCase): Outcome => ({
    id: found.id,
    want: found.result,
    have: Option.match(contextOf(found.context), {
      onNone: () => PARSE_FAILED,
      onSome: check(found.pattern),
    }),
  });

/** Pairs zizmor's recorded truthiness of a value with the one computed here. */
const booleanOutcome = (found: BooleanCase): Outcome => ({
  id: found.id,
  want: found.result,
  have: asBoolean(evaluationOf(found.value)),
});

/** Pairs zizmor's recorded numeric coercion of a value with the one computed here. */
const numberOutcome = (found: NumberCase): Outcome => ({
  id: found.id,
  want: numberKey(specialNumber(found.result)),
  have: numberKey(asNumber(evaluationOf(found.value))),
});

/**
 * Pairs zizmor's recorded answer on whether two expressions match up to operand order with the one
 * computed here.
 */
const commutativeOutcome = (found: CommutativeCase): Outcome => ({
  id: found.id,
  want: found.result,
  have: commutativeMatches(found.lhs)(found.rhs),
});

/**
 * Directory of the test file, where the gzipped zizmor recording is looked up.
 * @hime5 fu4.test.zizmor-expressions.test-directory
 */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/**
 * Reads, decompresses and decodes the zizmor expression recording.
 * @hime5 fu4.test.zizmor-expressions.recorded-cases
 */
const recorded = Effect.gen(function* recorded() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* here;
  const bytes = yield* fileSystem.readFile(path.join(dir, FIXTURE));
  const gzipped = new Blob([Uint8Array.from(bytes)]).stream();
  const text = yield* Effect.promise(() =>
    new Response(gzipped.pipeThrough(new DecompressionStream("gzip"))).text(),
  );
  return yield* Schema.decodeEffect(Recorded)(text);
});

/**
 * Node runtime that supplies the file system and path services to the test and is disposed after
 * it.
 * @hime5 fu4.test.zizmor-expressions.node-runtime
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("evaluates every expression zizmor's unit tests evaluate as zizmor does", () =>
  Effect.gen(function* matchesZizmor() {
    const found = yield* recorded;
    const outcomes = [
      ...pipe(found.parse, Arr.map(parseOutcome)),
      ...pipe(found.parentOf, Arr.map(patternOutcome(childOf))),
      ...pipe(found.patternMatches, Arr.map(patternOutcome(matchesPattern))),
      ...pipe(found.asBoolean, Arr.map(booleanOutcome)),
      ...pipe(found.asNumber, Arr.map(numberOutcome)),
      ...pipe(found.commutative, Arr.map(commutativeOutcome)),
    ];

    expect(verdictOf([])(outcomes)).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));
