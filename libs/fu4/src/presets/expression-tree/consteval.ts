import { Array as Arr, Match, Option, pipe } from "effect";

import type { BinaryOp, Evaluation, Expr, Literal } from "#/presets/expression-tree/types.ts";

import { evaluateCall } from "./call.ts";
import { asBoolean, booleanOf, semaCompare, semaEquals } from "./evaluation.ts";

/** Turns a literal written in an expression into its evaluated value. */
const literalValue = (literal: Literal): Evaluation => {
  if (literal.kind === "null") {
    return { type: "null" };
  }
  if (literal.kind === "string") {
    return { type: "string", value: literal.value };
  }
  if (literal.kind === "number") {
    return { type: "number", value: literal.value };
  }
  return booleanOf(literal.value);
};

/**
 * Comparison result meaning equal, against which the ordering operators test.
 * @hime5 fu4.consteval.equal-order
 */
const EQUAL = 0;

/** Builds an ordering operator that is false whenever the operands cannot be ordered. */
const ordered =
  (test: (order: number) => boolean) =>
  (left: Evaluation, right: Evaluation): Evaluation =>
    semaCompare(left)(right).pipe(Option.exists(test), booleanOf);

/**
 * Evaluation of each binary operator, with and and or returning an operand by truthiness as GitHub
 * Actions does.
 * @hime5 fu4.consteval.binary-operators
 */
const OPERATORS: Readonly<Record<BinaryOp, (left: Evaluation, right: Evaluation) => Evaluation>> = {
  and: (left, right) => {
    if (asBoolean(left)) {
      return right;
    }
    return left;
  },
  or: (left, right) => {
    if (asBoolean(left)) {
      return left;
    }
    return right;
  },
  eq: (left, right) => booleanOf(semaEquals(left)(right)),
  neq: (left, right) => booleanOf(!semaEquals(left)(right)),
  lt: ordered((order) => order < EQUAL),
  le: ordered((order) => order <= EQUAL),
  gt: ordered((order) => order > EQUAL),
  ge: ordered((order) => order >= EQUAL),
};

/** Marks an expression kind that cannot be evaluated without a runtime context. */
const none = (): Option.Option<Evaluation> => Option.none();

/**
 * Evaluates an expression that depends on no context or identifier, so lint rules can spot
 * conditions that are always true or always false.
 */
export const consteval = (expr: Expr): Option.Option<Evaluation> =>
  Match.value(expr).pipe(
    Match.discriminatorsExhaustive("type")({
      literal: ({ literal }) => Option.some(literalValue(literal)),
      binary: ({ lhs, op, rhs }) =>
        pipe(
          Option.all([consteval(lhs.expr), consteval(rhs.expr)]),
          Option.map(([left, right]) => OPERATORS[op](left, right)),
        ),
      not: ({ inner }) =>
        Option.map(consteval(inner.expr), (value) => booleanOf(!asBoolean(value))),
      call: ({ args, func }) =>
        pipe(
          args,
          Arr.map((arg) => consteval(arg.expr)),
          Option.all,
          Option.flatMap(evaluateCall(func)),
        ),
      star: none,
      identifier: none,
      index: none,
      context: none,
    }),
  );
