import { Array as Arr, Equal, Match, Option, String as Str, pipe } from "effect";

import type { ContextExpr, Evaluation, Expr, Spanned } from "#/presets/expression-tree/types.ts";

import { consteval } from "./consteval.ts";

/**
 * A context reference such as github.event.x found in an expression, with the node that spans it in
 * the source.
 */
export interface ContextAt {
  readonly context: ContextExpr;
  readonly spanned: Spanned;
}

/** Function call node of an expression tree. */
type CallExpr = Extract<Expr, { readonly type: "call" }>;

/** Structural comparison of two expression trees. */
type Equals = (left: Expr, right: Expr) => boolean;

/**
 * Binary operators whose operands may be swapped without changing the result, so swapped conditions
 * count as the same.
 * @hime5 fu4.walk.commutative-operators
 */
const COMMUTATIVE = new Set(["and", "or", "eq", "neq"]);

/**
 * Functions whose result carries their arguments' values through, so a context passed to them still
 * flows into the output.
 * @hime5 fu4.walk.dataflow-calls
 */
const DATAFLOW_CALLS = new Set(["tojson", "fromjson", "format", "join"]);

/**
 * Size of a condition and value pair in the arguments of case().
 * @hime5 fu4.walk.case-pair-size
 */
const PAIR = 2;

/**
 * Position of the value within each condition and value pair of case().
 * @hime5 fu4.walk.case-value-position
 */
const VALUE = 1;

/** Gives the empty child list of a leaf expression. */
const noSpanned = (): readonly Spanned[] => [];

/** Lists the direct subexpressions of a node, for walking the tree. */
export const childrenOf: (expr: Expr) => readonly Spanned[] = Match.type<Expr>().pipe(
  Match.discriminatorsExhaustive("type")({
    literal: noSpanned,
    star: noSpanned,
    identifier: noSpanned,
    call: (expr) => expr.args,
    context: (expr) => expr.parts,
    binary: (expr) => [expr.lhs, expr.rhs],
    not: (expr) => [expr.inner],
    index: (expr) => [expr.inner],
  }),
);

/** Collects every context reference anywhere in an expression. */
export const contexts = (spanned: Spanned): readonly ContextAt[] => {
  const { expr } = spanned;
  const inner = pipe(childrenOf(expr), Arr.flatMap(contexts));
  if (expr.type === "context") {
    return [{ context: expr, spanned }, ...inner];
  }
  return inner;
};

/** Picks the value out of one condition and value pair of case(). */
const valueOf = (chunk: readonly Spanned[]): readonly Spanned[] =>
  Option.toArray(Arr.get(chunk, VALUE));

/**
 * Selects the arguments of case() that can become its result: each pair's value and the trailing
 * default.
 */
const caseValues = (args: readonly Spanned[]): readonly Spanned[] => [
  ...pipe(args, Arr.chunksOf(PAIR), Arr.flatMap(valueOf)),
  ...Option.toArray(Arr.last(args)),
];

/** Follows a call to the context references whose values can reach its result. */
const callDataflow =
  (recurse: (spanned: Spanned) => readonly ContextAt[]) =>
  (expr: CallExpr): readonly ContextAt[] => {
    if (DATAFLOW_CALLS.has(expr.func)) {
      return pipe(expr.args, Arr.flatMap(recurse));
    }
    if (expr.func === "case") {
      return pipe(caseValues(expr.args), Arr.flatMap(recurse));
    }
    return [];
  };

/**
 * Collects the context references whose values can become the expression's result, such as for
 * injection checks, skipping those used only as conditions.
 */
export const dataflowContexts = (spanned: Spanned): readonly ContextAt[] => {
  const { expr } = spanned;
  if (expr.type === "call") {
    return callDataflow(dataflowContexts)(expr);
  }
  if (expr.type === "context") {
    return [{ context: expr, spanned }];
  }
  if (expr.type === "binary" && expr.op === "and") {
    return dataflowContexts(expr.rhs);
  }
  if (expr.type === "binary" && expr.op === "or") {
    return [...dataflowContexts(expr.lhs), ...dataflowContexts(expr.rhs)];
  }
  return [];
};

/** Lists the subexpressions that can become the result of an and/or chain. */
export const leafExpressions = (spanned: Spanned): readonly Spanned[] => {
  const { expr } = spanned;
  if (expr.type === "binary" && expr.op === "and") {
    return leafExpressions(expr.rhs);
  }
  if (expr.type === "binary" && expr.op === "or") {
    return [...leafExpressions(expr.lhs), ...leafExpressions(expr.rhs)];
  }
  return [spanned];
};

/** Tells whether an index is computed at runtime rather than a literal or a star. */
const isComputed = (inner: Spanned): boolean =>
  inner.expr.type !== "literal" && inner.expr.type !== "star";

/** Finds index accesses whose key is computed at runtime. */
export const computedIndices = (spanned: Spanned): readonly Spanned[] => {
  const { expr } = spanned;
  if (expr.type === "index") {
    return Option.toArray(Option.liftPredicate(spanned, () => isComputed(expr.inner)));
  }
  return pipe(childrenOf(expr), Arr.flatMap(computedIndices));
};

/** Finds the outermost subexpressions that evaluate to a constant, with their values. */
export const constevalSubexprs = (
  spanned: Spanned,
): readonly (readonly [Spanned, Evaluation])[] => {
  const own = pipe(
    Option.liftPredicate(spanned.expr, (expr) => expr.type !== "literal"),
    Option.flatMap(consteval),
  );
  if (Option.isSome(own)) {
    return [[spanned, own.value]];
  }
  return pipe(childrenOf(spanned.expr), Arr.flatMap(constevalSubexprs));
};

/** Tells whether two nodes are literals with the same value. */
const literalEquals = (left: Expr, right: Expr): boolean =>
  left.type === "literal" && right.type === "literal" && Equal.equals(left.literal, right.literal);

/** Compares two lists of subexpressions element by element. */
const listEquals =
  (equals: Equals) =>
  (left: readonly Spanned[], right: readonly Spanned[]): boolean =>
    left.length === right.length &&
    pipe(
      Arr.zip(left, right),
      Arr.every(([one, other]) => equals(one.expr, other.expr)),
    );

/**
 * Compares two nodes of the same kind, with identifiers case-insensitive and calls and operators
 * matched by name.
 */
const sameNode =
  (equals: Equals) =>
  (left: Expr, right: Expr): boolean => {
    const lists = listEquals(equals);
    if (left.type === "identifier" && right.type === "identifier") {
      return Str.toLowerCase(left.name) === Str.toLowerCase(right.name);
    }
    if (left.type === "call" && right.type === "call") {
      return left.func === right.func && lists(left.args, right.args);
    }
    if (left.type === "binary" && right.type === "binary") {
      return left.op === right.op && lists([left.lhs, left.rhs], [right.lhs, right.rhs]);
    }
    return lists(childrenOf(left), childrenOf(right));
  };

/** Structural equality of expression trees that ignores source spans. */
const exprEquals: Equals = (left, right) => {
  if (left.type === "literal") {
    return literalEquals(left, right);
  }
  return left.type === right.type && sameNode(exprEquals)(left, right);
};

/**
 * Tells whether two expressions are the same, allowing swapped operands of commutative operators.
 */
export const commutativeMatches =
  (left: Expr) =>
  (right: Expr): boolean => {
    if (left.type !== "binary" || right.type !== "binary") {
      return exprEquals(left, right);
    }
    if (left.op !== right.op) {
      return false;
    }
    const positional =
      commutativeMatches(left.lhs.expr)(right.lhs.expr) &&
      commutativeMatches(left.rhs.expr)(right.rhs.expr);
    return (
      positional ||
      (COMMUTATIVE.has(left.op) &&
        commutativeMatches(left.lhs.expr)(right.rhs.expr) &&
        commutativeMatches(left.rhs.expr)(right.lhs.expr))
    );
  };
