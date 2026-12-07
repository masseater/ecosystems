import { Array as Arr, Option, Record as Rec, String as Str } from "effect";

import type { Expr } from "#/presets/expression/ast.ts";
import { ANY, BOOL, NULL, NUMBER, STRING } from "#/presets/expression/types.ts";
import type { ExprType } from "#/presets/expression/types.ts";
import { quote, quotes, sortedQuotes } from "#/presets/text/index.ts";

import { checkArrayDeref } from "./check-array-deref.ts";
import { checkCall } from "./check-call.ts";
import { checkIndex } from "./check-index.ts";
import { checkObjectDeref } from "./check-object-deref.ts";
import { checkCompare, checkLogical, checkNot } from "./check-operators.ts";
import { AVAILABILITY_DOCS } from "./scope.ts";
import type { Scope } from "./scope.ts";

/**
 * Expression type each literal node evaluates to, so literals need no further checking.
 * @hime5 fu4.expression-check.literal-types
 */
const LITERALS: Readonly<Record<string, ExprType>> = {
  null: NULL,
  bool: BOOL,
  string: STRING,
  int: NUMBER,
  float: NUMBER,
};

/**
 * Context count meaning no context may be used at the current place.
 * @hime5 fu4.expression-check.no-contexts
 */
const NONE = 0;

/**
 * Context count that switches the note to the singular wording.
 * @hime5 fu4.expression-check.one-context
 */
const ONE = 1;

/**
 * Sentence listing the contexts available at the current place, for errors about a context used
 * where it is not allowed.
 */
const contextNote = (contexts: readonly string[]): string => {
  if (contexts.length === NONE) {
    return "no context is available here";
  }
  if (contexts.length === ONE) {
    return `available context is ${quotes(contexts)}`;
  }
  return `available contexts are ${quotes(contexts)}`;
};

/** Reports a context variable used in a workflow key where GitHub does not make it available. */
const checkContext = (scope: Scope, expr: Expr, name: string): void => {
  const { contexts } = scope.env;
  if (!Arr.contains(contexts, Str.toLowerCase(name))) {
    scope.fail(
      expr,
      `context ${quote(name)} is not allowed here. ${contextNote(contexts)}. ${AVAILABILITY_DOCS}`,
    );
  }
};

/**
 * Types a variable reference, reporting an undefined name and checking the context is available
 * here.
 */
const checkVariable = (scope: Scope, expr: Expr & { readonly type: "variable" }): ExprType =>
  Option.match(Rec.get(scope.env.vars, expr.name), {
    onNone: () => {
      scope.fail(
        expr,
        `undefined variable ${quote(expr.token.value)}. available variables are ${sortedQuotes(Rec.keys(scope.env.vars))}`,
      );
      return ANY;
    },
    onSome: (type) => {
      checkContext(scope, expr, expr.name);
      return type;
    },
  });

/**
 * Types function calls, negation, comparisons and logical operators by handing each to its checker.
 */
const checkOperation = (scope: Scope, expr: Expr): ExprType => {
  if (expr.type === "call") {
    return checkCall(scope)({ expr, callee: expr.callee, args: expr.args });
  }
  if (expr.type === "not") {
    return checkNot(scope)(expr, expr.operand);
  }
  if (expr.type === "compare") {
    return checkCompare(scope)(expr, expr);
  }
  if (expr.type === "logical") {
    return checkLogical(scope)(expr);
  }
  return ANY;
};

/**
 * Types property access, object filters and indexing, falling back to operators for other nodes.
 */
const checkAccess = (scope: Scope, expr: Expr): ExprType => {
  if (expr.type === "object-deref") {
    return checkObjectDeref(scope)({ expr, receiver: expr.receiver, property: expr.property });
  }
  if (expr.type === "array-deref") {
    return checkArrayDeref(scope)(expr, expr.receiver);
  }
  if (expr.type === "index") {
    return checkIndex(scope)(expr, expr.operand, expr.index);
  }
  return checkOperation(scope, expr);
};

/**
 * Type checks one GitHub Actions expression node in a scope and returns the type it evaluates to.
 */
export const checkExpr =
  (scope: Scope) =>
  (expr: Expr): ExprType => {
    if (expr.type === "variable") {
      return checkVariable(scope, expr);
    }
    return Option.getOrElse(Rec.get(LITERALS, expr.type), () => checkAccess(scope, expr));
  };
