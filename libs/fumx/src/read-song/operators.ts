import { Array as Arr, Match, Option, pipe } from "effect";

import type { Binary } from "#generated/langium/ast.ts";

import { MEASURE, MEASURES } from "./measures.ts";
import type { From } from "./problem.ts";
import { fits, scalar } from "./types.ts";
import type { Scalar, Type } from "./types.ts";
import { boolValue, numberValue, sameValue } from "./values.ts";
import type { Value } from "./values.ts";

/**
 * Cents in a semitone, for turning a fractional pitch into midi and cents.
 * @hime5 fumx.operators.cents
 */
const CENTS = 100;

/**
 * Zero ticks, the bound a computed duration must exceed.
 * @hime5 fumx.operators.empty
 */
const EMPTY = 0;

/** Infix operators the song language allows. */
export type Operator = Binary["operator"];

/** Result of applying an operator, either a value or a message explaining why it failed. */
export type Outcome =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly message: string };

/** Left and right operand values of an infix operation. */
export interface Pair {
  readonly left: Value;
  readonly right: Value;
}

/** Result type an operator yields for given operand types and how it computes the value. */
export interface Rule {
  readonly result: Type;
  readonly apply: From<Pair, Outcome>;
}

/** Operator with the types on either side, used to look up its rule. */
export interface Operands {
  readonly operator: Operator;
  readonly left: Type;
  readonly right: Type;
}

/** Wraps a value as a successful operation result. */
const ok: From<Value, Outcome> = (value) => ({ ok: true, value });

/**
 * Number behind a value used in arithmetic, such as ticks of a duration or fractional midi of a
 * pitch.
 */
const amountOf: From<Value, number> = (value) =>
  Match.value(value).pipe(
    Match.discriminators("kind")({
      duration: (duration) => duration.ticks,
      pitch: (pitch) => pitch.midi + pitch.cents / CENTS,
    }),
    Match.when({ value: Match.number }, (amount) => amount.value),
    Match.orElse(() => Number.NaN),
  );

/**
 * Number functions behind the arithmetic operators.
 * @hime5 fumx.operators.arithmetic
 */
const ARITHMETIC: Readonly<Record<string, From<readonly [number, number], number>>> = {
  "+": ([left, right]) => left + right,
  "-": ([left, right]) => left - right,
  "*": ([left, right]) => left * right,
  "/": ([left, right]) => left / right,
  mod: ([left, right]) => left % right,
};

/**
 * Number functions behind the ordering comparisons.
 * @hime5 fumx.operators.compare
 */
const COMPARE: Readonly<Record<string, From<readonly [number, number], boolean>>> = {
  "<": ([left, right]) => left < right,
  "<=": ([left, right]) => left <= right,
  ">": ([left, right]) => left > right,
  ">=": ([left, right]) => left >= right,
};

/** Turns a tick count back into a duration, failing unless it is a positive whole number. */
const durationMade: From<number, Outcome> = (ticks) => {
  if (!Number.isInteger(ticks) || ticks <= EMPTY) {
    return { ok: false, message: "音価が正の長さになりません" };
  }
  return ok({ kind: "duration", ticks });
};

/** Turns a fractional midi number back into a pitch with rounded cents. */
const pitchMade: From<number, Outcome> = (amount) => {
  const midi = Math.round(amount);
  return ok({ kind: "pitch", midi, cents: Math.round((amount - midi) * CENTS) });
};

/**
 * Converts an arithmetic result back into a value of the given kind, failing for non-finite
 * results.
 */
const made: From<Scalar, From<number, Outcome>> = (kind) => (amount) => {
  if (!Number.isFinite(amount)) {
    return { ok: false, message: "計算の結果が数になりません" };
  }
  return Match.value(kind).pipe(
    Match.when("duration", () => durationMade(amount)),
    Match.when("pitch", () => pitchMade(amount)),
    Match.when(
      (name): name is (typeof MEASURES)[number] => Arr.contains(MEASURES, name),
      (measure) => ok({ kind: measure, value: amount }),
    ),
    Match.orElse(() => ok(numberValue(amount))),
  );
};

/** Applies an arithmetic operator to two operands and produces a value of the given kind. */
const numeric: From<Operator, From<Scalar, From<Pair, Outcome>>> =
  (operator) =>
  (kind) =>
  ({ left, right }) =>
    pipe(
      Option.fromNullishOr(ARITHMETIC[operator]),
      Option.match({
        onNone: () => ({ ok: false, message: `${operator} は数に使えません` }),
        onSome: (compute) => made(kind)(compute([amountOf(left), amountOf(right)])),
      }),
    );

/**
 * Kinds that may be added, subtracted and scaled.
 * @hime5 fumx.operators.countable
 */
const COUNTABLE: readonly string[] = ["number", ...MEASURES, "duration"];

/** Kind of a non-list, known type, or none. */
const scalarOf: From<Type, Option.Option<Scalar>> = (type) => {
  if (type.kind === "list" || type.kind === "unknown") {
    return Option.none();
  }
  return Option.some(type.kind);
};

/** Rule yielding a boolean decided by a predicate over the operands. */
const boolRule = (holds: From<Pair, boolean>): Rule => ({
  result: scalar("bool"),
  apply: (pair) => ok(boolValue(holds(pair))),
});

/** Arithmetic rule producing a value of the given kind. */
const ruled: From<Scalar, From<Operator, Rule>> = (kind) => (operator) => ({
  result: scalar(kind),
  apply: numeric(operator)(kind),
});

/**
 * Allows adding or subtracting like quantities, shifting a pitch by semitones and taking the
 * interval between pitches.
 */
const additiveRule: From<Operands, Option.Option<Rule>> = ({ operator, left, right }) => {
  if (operator !== "+" && operator !== "-") {
    return Option.none();
  }
  if (left.kind === "pitch" && right.kind === "semitones") {
    return Option.some(ruled("pitch")(operator));
  }
  if (operator === "-" && left.kind === "pitch" && right.kind === "pitch") {
    return Option.some(ruled(MEASURE.semitones)(operator));
  }
  return pipe(
    scalarOf(left),
    Option.filter((kind) => kind === right.kind && Arr.contains(COUNTABLE, kind)),
    Option.map((kind) => ruled(kind)(operator)),
  );
};

/**
 * Allows multiplying, dividing or taking the remainder of a quantity by a number, and dividing like
 * quantities into a ratio.
 */
const scalingRule: From<Operands, Option.Option<Rule>> = ({ operator, left, right }) => {
  if (operator === "*" && left.kind === "number") {
    return pipe(
      scalarOf(right),
      Option.filter((kind) => Arr.contains(COUNTABLE, kind)),
      Option.map((kind) => ruled(kind)(operator)),
    );
  }
  if (operator !== "*" && operator !== "/" && operator !== "mod") {
    return Option.none();
  }
  const counted = pipe(
    scalarOf(left),
    Option.filter((kind) => Arr.contains(COUNTABLE, kind)),
  );
  if (right.kind === "number") {
    return pipe(
      counted,
      Option.map((kind) => ruled(kind)(operator)),
    );
  }
  return pipe(
    counted,
    Option.filter((kind) => operator === "/" && kind === right.kind),
    Option.map(() => ruled("number")(operator)),
  );
};

/** Concatenates two strings or two lists. */
const joinedValue: From<Pair, Outcome> = ({ left, right }) => {
  if (left.kind === "string" && right.kind === "string") {
    return ok({ kind: "string", value: `${left.value}${right.value}` });
  }
  if (left.kind === "list" && right.kind === "list") {
    return ok({ kind: "list", items: Arr.appendAll(left.items, right.items) });
  }
  return { ok: false, message: "つなげられない値です" };
};

/** Allows + to concatenate strings or lists of compatible elements. */
const joinRule: From<Operands, Option.Option<Rule>> = ({ operator, left, right }) => {
  const joinable =
    (left.kind === "string" && right.kind === "string") ||
    (left.kind === "list" && right.kind === "list" && fits(left)(right));
  if (operator !== "+" || !joinable) {
    return Option.none();
  }
  return Option.some({ result: left, apply: joinedValue });
};

/** Allows equality and inequality between compatible types. */
const equalityRule: From<Operands, Option.Option<Rule>> = ({ operator, left, right }) => {
  if ((operator !== "==" && operator !== "!=") || !fits(left)(right)) {
    return Option.none();
  }
  const wanted = operator === "==";
  return Option.some(
    boolRule(({ left: first, right: second }) => sameValue(first)(second) === wanted),
  );
};

/** Allows ordering comparisons between quantities or pitches of the same kind. */
const orderRule: From<Operands, Option.Option<Rule>> = ({ operator, left, right }) =>
  pipe(
    Option.fromNullishOr(COMPARE[operator]),
    Option.filter(
      () => left.kind === right.kind && Arr.contains([...COUNTABLE, "pitch"], left.kind),
    ),
    Option.map((compare) =>
      boolRule(({ left: first, right: second }) => compare([amountOf(first), amountOf(second)])),
    ),
  );

/** Whether a value is boolean true. */
const truthOf: From<Value, boolean> = (value) => value.kind === "bool" && value.value;

/** Allows and and or between booleans. */
const logicRule: From<Operands, Option.Option<Rule>> = ({ operator, left, right }) => {
  if ((operator !== "and" && operator !== "or") || left.kind !== "bool" || right.kind !== "bool") {
    return Option.none();
  }
  const both = operator === "and";
  return Option.some(
    boolRule(({ left: first, right: second }) => {
      if (both) {
        return truthOf(first) && truthOf(second);
      }
      return truthOf(first) || truthOf(second);
    }),
  );
};

/**
 * Rule finders tried in turn to type and evaluate an infix operation.
 * @hime5 fumx.operators.rules
 */
const RULES: readonly From<Operands, Option.Option<Rule>>[] = [
  additiveRule,
  scalingRule,
  joinRule,
  equalityRule,
  orderRule,
  logicRule,
];

/** Finds the first rule that accepts an operator with the given operand types. */
export const ruleOf: From<Operands, Option.Option<Rule>> = (operands) =>
  pipe(
    RULES,
    Arr.findFirst((rule) => rule(operands)),
  );

/** Element type of a list type, or none for other types. */
export const elementOf: From<Type, Option.Option<Type>> = (type) => {
  if (type.kind === "list") {
    return Option.some(type.element);
  }
  return Option.none();
};
