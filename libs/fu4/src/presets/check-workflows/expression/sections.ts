import { Array as Arr, Option, Record as Rec, Result, String as Str, pipe } from "effect";

import { BOOL, assignable, describe, parse } from "#/presets/expression/index.ts";
import type { ExprType } from "#/presets/expression/index.ts";
import { quote } from "#/presets/text/index.ts";
import { containsExpression, isExpressionAssigned } from "#/presets/workflow/index.ts";
import type { Container, Env, Concurrency, Defaults } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import type { ExprEnv } from "./env.ts";
import { checkNode, report } from "./scan.ts";
import { checkBool, checkObjectExpr, checkString, checkStrings } from "./strings.ts";
import type { Maybe } from "./strings.ts";

/**
 * Closing braces appended to a bare if condition so it parses like a full embedded expression.
 * @hime5 fu4.check-workflows-sections.close-braces
 */
const CLOSE = "}}";

/**
 * Count of embedded expressions an if condition must hold for its type to be taken from it.
 * @hime5 fu4.check-workflows-sections.single-expression
 */
const SINGLE = 1;

/**
 * Type-checks an env section, either as one object expression or as each variable's name and value.
 */
export const checkEnv =
  (env: ExprEnv) =>
  (found: Maybe<Env>, key: string): void => {
    for (const vars of Option.toArray(Option.fromNullishOr(found))) {
      const expression = Option.fromNullishOr(vars.expression);
      if (Option.isSome(expression)) {
        checkObjectExpr(env)(expression.value, "env", key);
      } else {
        for (const each of Rec.values(vars.vars)) {
          checkString(env)(each.name, key);
          checkString(env)(each.value, key);
        }
      }
    }
  };

/** Joins a context key with a child section name, keeping the key when no child is given. */
const childKeyOf = (key: string, child: string): string => {
  if (Str.isEmpty(child)) {
    return key;
  }
  return `${key}.${child}`;
};

/**
 * Type-checks a container's registry credentials, either as one object expression or as username
 * and password.
 */
const checkCredentials = (env: ExprEnv, container: Container, key: string): void => {
  for (const credentials of Option.toArray(Option.fromNullishOr(container.credentials))) {
    const credentialsKey = `${key}.credentials`;
    const expression = Option.fromNullishOr(credentials.expression);
    if (Option.isSome(expression)) {
      checkObjectExpr(env)(expression.value, "credentials", credentialsKey);
    } else {
      checkString(env)(credentials.username, credentialsKey);
      checkString(env)(credentials.password, credentialsKey);
    }
  }
};

/** Type-checks every expression field of a job or service container definition. */
export const checkContainer =
  (env: ExprEnv) =>
  (found: Maybe<Container>, key: string, child: string): void => {
    for (const container of Option.toArray(Option.fromNullishOr(found))) {
      const childKey = childKeyOf(key, child);
      checkString(env)(container.image, key);
      checkCredentials(env, container, childKey);
      checkEnv(env)(container.env, `${childKey}.env.<env_id>`);
      checkStrings(env)(container.ports, key);
      checkStrings(env)(container.volumes, key);
      checkString(env)(container.options, key);
    }
  };

/** Type-checks the group and cancel-in-progress fields of a concurrency section. */
export const checkConcurrency =
  (env: ExprEnv) =>
  (found: Maybe<Concurrency>, key: string): void => {
    for (const concurrency of Option.toArray(Option.fromNullishOr(found))) {
      checkString(env)(concurrency.group, key);
      checkBool(env)(concurrency.cancelInProgress, key);
    }
  };

/** Type-checks the shell and working directory of a defaults.run section. */
export const checkDefaults =
  (env: ExprEnv) =>
  (found: Maybe<Defaults>, key: string): void => {
    const run = pipe(
      Option.fromNullishOr(found),
      Option.flatMap((defaults) => Option.fromNullishOr(defaults.run)),
    );
    for (const each of Option.toArray(run)) {
      checkString(env)(each.shell, key);
      checkString(env)(each.workingDirectory, key);
    }
  };

/**
 * Infers the type of an if condition written with expression braces, only when the whole value is
 * one expression.
 */
const embedded = (env: ExprEnv, text: Text, key: string): Option.Option<ExprType> => {
  const typed = checkString(env)(text, key);
  return pipe(
    Arr.head(typed),
    Option.filter(() => typed.length === SINGLE && isExpressionAssigned(text.value)),
    Option.map((one) => one.type),
  );
};

/** Parses and infers the type of an if condition written without expression braces. */
const bare = (env: ExprEnv, text: Text, key: string): Option.Option<ExprType> => {
  const parsed = parse(`${text.value}${CLOSE}`).result;
  if (Result.isFailure(parsed)) {
    report(env)(text)(parsed.failure);
    return Option.none();
  }
  return checkNode(env)({ untrusted: false, key })(parsed.success, text);
};

/** Infers an if condition's type, whether written with or without expression braces. */
const conditionOf = (env: ExprEnv, text: Text, key: string): Option.Option<ExprType> => {
  if (containsExpression(text.value)) {
    return embedded(env, text, key);
  }
  return bare(env, text, key);
};

/** Reports an if condition whose inferred type cannot be used as bool. */
export const checkIf =
  (env: ExprEnv) =>
  (found: Maybe<Text>, key: string): void => {
    for (const text of Option.toArray(Option.fromNullishOr(found))) {
      const condition = conditionOf(env, text, key);
      const wrong = pipe(
        condition,
        Option.filter((type) => !assignable(BOOL)(type)),
      );
      for (const type of Option.toArray(wrong)) {
        env.fail(
          text,
          `"if" condition should be type "bool" but got type ${quote(describe(type))}`,
        );
      }
    }
  };
