import { Array as Arr, Number as Num, Option, String as Str, pipe } from "effect";

import type { Evaluation, FunctionName } from "#/presets/expression-tree/types.ts";

import {
  booleanOf,
  display,
  fromJson,
  isPrimitive,
  semaEquals,
  stringOf,
  toJson,
  upperSpecial,
} from "./evaluation.ts";
import { formatTemplate } from "./format.ts";

/**
 * Built-in functions that GitHub Actions expressions accept, in lower case because calls match
 * without regard to case.
 * @hime5 fu4.expression-tree-call.function-names
 */
const NAMES = new Set<string>([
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
]);

/**
 * Argument count of the job status functions.
 * @hime5 fu4.expression-tree-call.no-args
 */
const NO_ARGS = 0;

/**
 * Argument count of single-argument functions and the minimum of join and hashFiles.
 * @hime5 fu4.expression-tree-call.one-arg
 */
const ONE_ARG = 1;

/**
 * Argument count of two-argument functions, and the size of each condition and value arm of case.
 * @hime5 fu4.expression-tree-call.pair
 */
const PAIR = 2;

/**
 * Fewest arguments case takes: one condition, its value and a default.
 * @hime5 fu4.expression-tree-call.case-minimum
 */
const CASE_MINIMUM = 3;

/**
 * Remainder that a valid case argument count leaves when divided by two, because of the trailing
 * default.
 * @hime5 fu4.expression-tree-call.case-odd-remainder
 */
const ODD = 1;

/**
 * Trailing default of case, set aside before pairing conditions with values.
 * @hime5 fu4.expression-tree-call.case-default-arm
 */
const DEFAULT_ARM = 1;

/** Recognizes a called name as a built-in function, ignoring case. */
export const functionOf = (name: string): Option.Option<FunctionName> =>
  Option.liftPredicate(Str.toLowerCase(name), (each): each is FunctionName => NAMES.has(each));

/**
 * Argument counts each built-in function accepts, used to report a call with a wrong number of
 * arguments.
 * @hime5 fu4.expression-tree-call.arity
 */
const ARITY: Readonly<Record<FunctionName, (count: number) => boolean>> = {
  contains: (count) => count === PAIR,
  startswith: (count) => count === PAIR,
  endswith: (count) => count === PAIR,
  tojson: (count) => count === ONE_ARG,
  fromjson: (count) => count === ONE_ARG,
  join: (count) => Num.between(count, { minimum: ONE_ARG, maximum: PAIR }),
  hashfiles: (count) => count >= ONE_ARG,
  case: (count) => count >= CASE_MINIMUM && count % PAIR === ODD,
  success: (count) => count === NO_ARGS,
  always: (count) => count === NO_ARGS,
  cancelled: (count) => count === NO_ARGS,
  failure: (count) => count === NO_ARGS,
  format: () => true,
};

/** Reports the function's name when a call passes an argument count it does not accept. */
export const checkArity =
  (func: FunctionName) =>
  (count: number): Option.Option<string> =>
    Option.liftPredicate(func, (each) => !ARITY[each](count));

/** Evaluates format by filling its template with the remaining arguments. */
const format = (args: readonly Evaluation[]): Option.Option<Evaluation> =>
  Option.map(formatTemplate(args), stringOf);

/** Takes the first two arguments of a call when both are present. */
const pairOf = (args: readonly Evaluation[]): Option.Option<readonly [Evaluation, Evaluation]> => {
  const [first, second] = args;
  return Option.all([Option.fromNullishOr(first), Option.fromNullishOr(second)]);
};

/** Upper-cases a value's displayed text, since contains compares without regard to case. */
const upperDisplay = (value: Evaluation): string => Str.toUpperCase(display(value));

/**
 * Evaluates contains: membership for an array, case-insensitive substring search for a primitive,
 * unknown for an object.
 */
const contains = (args: readonly Evaluation[]): Option.Option<Evaluation> =>
  Option.flatMap(pairOf(args), ([search, item]) => {
    if (search.type === "array") {
      const found = pipe(
        search.items,
        Arr.some((each) => semaEquals(each)(item)),
      );
      return Option.some(booleanOf(found));
    }
    if (search.type === "object") {
      return Option.none();
    }
    const matched = pipe(upperDisplay(search), Str.includes(upperDisplay(item)));
    return Option.some(booleanOf(matched));
  });

/** Builds startsWith or endsWith, comparing displayed primitives without regard to case. */
const affix =
  (test: (needle: string) => (haystack: string) => boolean) =>
  (args: readonly Evaluation[]): Option.Option<Evaluation> =>
    Option.map(pairOf(args), ([haystack, needle]) => {
      if (!isPrimitive(haystack) || !isPrimitive(needle)) {
        return booleanOf(false);
      }
      const matched = test(upperSpecial(display(needle)))(upperSpecial(display(haystack)));
      return booleanOf(matched);
    });

/** Evaluates join, gluing array items with a separator that defaults to a comma. */
const join = (args: readonly Evaluation[]): Option.Option<Evaluation> =>
  Option.map(Arr.head(args), (value) => {
    const [, second] = args;
    const separator = Option.match(Option.fromNullishOr(second), {
      onNone: () => ",",
      onSome: display,
    });
    if (value.type === "array") {
      return pipe(value.items, Arr.map(display), Arr.join(separator), stringOf);
    }
    if (value.type === "object") {
      return stringOf("");
    }
    return stringOf(display(value));
  });

/** Evaluates case: the value of the first true condition, or the default when none holds. */
const caseOf = (args: readonly Evaluation[]): Option.Option<Evaluation> => {
  for (const [predicate, value] of Arr.chunksOf(Arr.dropRight(args, DEFAULT_ARM), PAIR)) {
    if (predicate.type !== "boolean") {
      return Option.none();
    }
    if (predicate.value) {
      return Option.fromNullishOr(value);
    }
  }
  return Arr.last(args);
};

/**
 * Constant-folding implementations of the built-in functions whose result depends only on their
 * arguments.
 * @hime5 fu4.expression-tree-call.evaluators
 */
const FUNCTIONS: Partial<
  Readonly<Record<FunctionName, (args: readonly Evaluation[]) => Option.Option<Evaluation>>>
> = {
  format,
  contains,
  startswith: affix(Str.startsWith),
  endswith: affix(Str.endsWith),
  tojson: (args) => Option.map(Arr.head(args), (value) => stringOf(toJson(value))),
  fromjson: (args) =>
    pipe(
      Arr.head(args),
      Option.map(display),
      Option.filter((text) => !Str.isEmpty(Str.trim(text))),
      Option.flatMap(fromJson),
    ),
  join,
  case: caseOf,
};

/**
 * Folds a call to a constant when its function can be evaluated statically with these arguments.
 */
export const evaluateCall =
  (func: FunctionName) =>
  (args: readonly Evaluation[]): Option.Option<Evaluation> =>
    pipe(
      Option.fromNullishOr(FUNCTIONS[func]),
      Option.flatMap((evaluate) => evaluate(args)),
    );
