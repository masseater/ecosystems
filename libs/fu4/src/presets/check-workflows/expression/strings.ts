import { Array as Arr, Option, pipe } from "effect";

import { describe } from "#/presets/expression/index.ts";
import type { ExprType } from "#/presets/expression/index.ts";
import { quote } from "#/presets/text/index.ts";
import type { Bool, Float, Int } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import type { ExprEnv, Typed } from "./env.ts";
import { checkExprsIn } from "./scan.ts";

/**
 * Count of embedded expressions a value must hold when it has to resolve to exactly one typed
 * result.
 * @hime5 fu4.check-workflows-strings.single-expression
 */
const SINGLE = 1;

/**
 * Expression result kinds that print badly when interpolated into a template, so they are reported.
 * @hime5 fu4.check-workflows-strings.evaluated-badly
 */
const EVALUATED_BADLY: readonly string[] = ["object", "array", "null"];

/** Workflow field that may be left out of the YAML. */
export type Maybe<Value> = Value | undefined;

/**
 * Reports interpolated expressions whose result is an object, array or null, since GitHub renders
 * those poorly in text.
 */
const checkEvaluated = (env: ExprEnv, typed: readonly Typed[]): void => {
  for (const each of typed) {
    if (Arr.contains(EVALUATED_BADLY, each.type.kind)) {
      env.fail(
        each,
        `object, array, and null values should not be evaluated in template with \${{ }} but evaluating the value of type ${describe(each.type)}`,
      );
    }
  }
};

/**
 * Type-checks every embedded expression of an optional text, marking whether the context is a
 * script where untrusted input is dangerous.
 */
const checkTemplate =
  (env: ExprEnv, untrusted: boolean) =>
  (text: Maybe<Text>, key: string): readonly Typed[] =>
    pipe(
      Option.fromNullishOr(text),
      Option.flatMap(checkExprsIn(env)({ untrusted, key })),
      Option.map((typed) => {
        checkEvaluated(env, typed);
        return typed;
      }),
      Option.getOrElse((): readonly Typed[] => []),
    );

/** Type-checks the embedded expressions of an ordinary workflow text field. */
export const checkString = (env: ExprEnv): ReturnType<typeof checkTemplate> =>
  checkTemplate(env, false);

/**
 * Type-checks the embedded expressions of a run script, where untrusted inputs are flagged as
 * injection risks.
 */
export const checkScript = (env: ExprEnv): ReturnType<typeof checkTemplate> =>
  checkTemplate(env, true);

/** Type-checks the embedded expressions of every text in a list field. */
export const checkStrings =
  (env: ExprEnv) =>
  (texts: readonly Text[], key: string): void => {
    for (const text of texts) {
      checkString(env)(text, key);
    }
  };

/** Requires a field to hold exactly one embedded expression and returns its inferred type. */
export const checkOne =
  (env: ExprEnv) =>
  (text: Maybe<Text>, what: string, key: string): Option.Option<ExprType> => {
    const found = Option.fromNullishOr(text);
    if (Option.isNone(found)) {
      return Option.none();
    }
    const typed = checkExprsIn(env)({ untrusted: false, key })(found.value);
    if (Option.isNone(typed)) {
      return Option.none();
    }
    if (typed.value.length !== SINGLE) {
      env.fail(
        found.value,
        `one \${{ }} expression should be included in ${quote(what)} value but got ${String(typed.value.length)} expressions`,
      );
      return Option.none();
    }
    return Option.map(Arr.last(typed.value), (last) => last.type);
  };

/** What an expression in a field must evaluate to, with the field's label for error messages. */
export interface Expected {
  readonly what: string;
  readonly name: string;
  readonly kinds: readonly string[];
}

/** Reports an expression whose inferred kind is not among the kinds a field accepts. */
export const expectType =
  (env: ExprEnv) =>
  (text: Text) =>
  (type: ExprType, expected: Expected): Option.Option<ExprType> => {
    if (Arr.contains(expected.kinds, type.kind)) {
      return Option.some(type);
    }
    env.fail(
      text,
      `type of expression at ${quote(expected.what)} must be ${expected.name} but found type ${describe(type)}`,
    );
    return Option.none();
  };

/** Builds the expectation that a field accepts a given kind or any. */
const expectedOf = (what: string, name: string): Expected => ({ what, name, kinds: [name, "any"] });

/** Reports an already inferred type at a field that must be an object. */
export const checkObjectType =
  (env: ExprEnv) =>
  (text: Text) =>
  (type: ExprType, what: string): Option.Option<ExprType> =>
    expectType(env)(text)(type, expectedOf(what, "object"));

/** Requires a field to be one expression of a given kind and returns its inferred type. */
const checkTyped =
  (env: ExprEnv, name: string) =>
  (text: Maybe<Text>, what: string, key: string): Option.Option<ExprType> =>
    pipe(
      Option.all([checkOne(env)(text, what, key), Option.fromNullishOr(text)]),
      Option.flatMap(([type, found]) => expectType(env)(found)(type, expectedOf(what, name))),
    );

/** Requires a field written as a single expression to evaluate to an object. */
export const checkObjectExpr = (env: ExprEnv): ReturnType<typeof checkTyped> =>
  checkTyped(env, "object");

/** Requires a field written as a single expression to evaluate to an array. */
export const checkArrayExpr = (env: ExprEnv): ReturnType<typeof checkTyped> =>
  checkTyped(env, "array");

/** Reports a boolean field given as an expression that does not evaluate to bool. */
export const checkBool =
  (env: ExprEnv) =>
  (value: Maybe<Bool>, key: string): void => {
    const expression = pipe(
      Option.fromNullishOr(value),
      Option.flatMap((found) => Option.fromNullishOr(found.expression)),
    );
    for (const text of Option.toArray(expression)) {
      const type = Option.filter(
        checkOne(env)(text, "bool value", key),
        (found) => found.kind !== "bool" && found.kind !== "any",
      );
      for (const found of Option.toArray(type)) {
        env.fail(text, `type of expression must be bool but found type ${describe(found)}`);
      }
    }
  };

/** Reports a numeric field given as an expression that does not evaluate to a number. */
export const checkNumber =
  (env: ExprEnv) =>
  (value: Maybe<Float | Int>, what: string, key: string): void => {
    for (const found of Option.toArray(Option.fromNullishOr(value))) {
      checkTyped(env, "number")(found.expression, what, key);
    }
  };
