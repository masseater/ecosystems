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

/** @hime5 fu4.expression-tree-call.function-names Built-in functions that GitHub Actions expressions accept, in lower case because calls match without regard to case. */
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

/** @hime5 fu4.expression-tree-call.no-args Argument count of the job status functions. */
const NO_ARGS = 0;

/** @hime5 fu4.expression-tree-call.one-arg Argument count of single-argument functions and the minimum of join and hashFiles. */
const ONE_ARG = 1;

/** @hime5 fu4.expression-tree-call.pair Argument count of two-argument functions, and the size of each condition and value arm of case. */
const PAIR = 2;

/** @hime5 fu4.expression-tree-call.case-minimum Fewest arguments case takes: one condition, its value and a default. */
const CASE_MINIMUM = 3;

/** @hime5 fu4.expression-tree-call.case-odd-remainder Remainder that a valid case argument count leaves when divided by two, because of the trailing default. */
const ODD = 1;

/** @hime5 fu4.expression-tree-call.case-default-arm Trailing default of case, set aside before pairing conditions with values. */
const DEFAULT_ARM = 1;

export const functionOf = (name: string): Option.Option<FunctionName> =>
  Option.liftPredicate(Str.toLowerCase(name), (each): each is FunctionName => NAMES.has(each));

/** @hime5 fu4.expression-tree-call.arity Argument counts each built-in function accepts, used to report a call with a wrong number of arguments. */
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

export const checkArity =
  (func: FunctionName) =>
  (count: number): Option.Option<string> =>
    Option.liftPredicate(func, (each) => !ARITY[each](count));

const format = (args: readonly Evaluation[]): Option.Option<Evaluation> =>
  Option.map(formatTemplate(args), stringOf);

const pairOf = (args: readonly Evaluation[]): Option.Option<readonly [Evaluation, Evaluation]> => {
  const [first, second] = args;
  return Option.all([Option.fromNullishOr(first), Option.fromNullishOr(second)]);
};

const upperDisplay = (value: Evaluation): string => Str.toUpperCase(display(value));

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

/** @hime5 fu4.expression-tree-call.evaluators Constant-folding implementations of the built-in functions whose result depends only on their arguments. */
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

export const evaluateCall =
  (func: FunctionName) =>
  (args: readonly Evaluation[]): Option.Option<Evaluation> =>
    pipe(
      Option.fromNullishOr(FUNCTIONS[func]),
      Option.flatMap((evaluate) => evaluate(args)),
    );
