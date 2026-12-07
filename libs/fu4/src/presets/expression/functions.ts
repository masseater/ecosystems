import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Expr } from "#/presets/expression/ast.ts";
import { ANY, BOOL, STRING, arrayOf, describe } from "#/presets/expression/types.ts";
import type { ExprType } from "#/presets/expression/types.ts";

/** Declared parameters, result and purity of a built-in GitHub Actions expression function. */
export interface Signature {
  readonly name: string;
  readonly ret: ExprType;
  readonly params: readonly ExprType[];
  readonly variadic: boolean;
  readonly constant: boolean;
}

/** Optional variadic and purity flags of a function overload. */
interface Shape {
  readonly variadic?: boolean;
  readonly constant?: boolean;
}

/**
 * Array of strings, the parameter type of join.
 * @hime5 fu4.expression-functions.strings
 */
const STRINGS = arrayOf(STRING);

/**
 * Overload flags of functions whose result depends only on their arguments.
 * @hime5 fu4.expression-functions.pure
 */
const PURE: Shape = { constant: true };

/**
 * Overload flags of functions whose result depends on the run state, such as job status checks.
 * @hime5 fu4.expression-functions.impure
 */
const IMPURE: Shape = { constant: false };

/** Builds an overload declaration from a name, result, parameters and flags. */
const signature =
  (name: string, ret: ExprType, ...params: readonly ExprType[]) =>
  (shape: Shape): Signature => ({
    name,
    ret,
    params,
    variadic: shape.variadic ?? false,
    constant: shape.constant ?? false,
  });

/**
 * Built-in functions of GitHub Actions expressions keyed by lowercase name, with their overloads.
 * @hime5 fu4.expression-functions.functions
 */
export const FUNCTIONS: Readonly<Record<string, readonly Signature[]>> = {
  contains: [
    signature("contains", BOOL, STRING, STRING)(PURE),
    signature("contains", BOOL, arrayOf(ANY), ANY)(PURE),
  ],
  startswith: [signature("startsWith", BOOL, STRING, STRING)(PURE)],
  endswith: [signature("endsWith", BOOL, STRING, STRING)(PURE)],
  format: [signature("format", STRING, STRING, ANY)({ variadic: true, constant: true })],
  join: [
    signature("join", STRING, STRINGS, STRING)(PURE),
    signature("join", STRING, STRINGS)(PURE),
  ],
  tojson: [signature("toJSON", STRING, ANY)(PURE)],
  fromjson: [signature("fromJSON", ANY, STRING)(IMPURE)],
  hashfiles: [signature("hashFiles", STRING, STRING)({ variadic: true, constant: false })],
  success: [signature("success", BOOL)(IMPURE)],
  always: [signature("always", BOOL)(IMPURE)],
  cancelled: [signature("cancelled", BOOL)(IMPURE)],
  failure: [signature("failure", BOOL)(IMPURE)],
  case: [signature("case", ANY, BOOL, ANY, ANY)({ variadic: true, constant: true })],
};

/**
 * Finds the overloads of a called function, matching its name case-insensitively as GitHub Actions
 * does.
 */
export const signaturesOf = (callee: string): Option.Option<readonly Signature[]> =>
  Rec.get(FUNCTIONS, Str.toLowerCase(callee));

/**
 * Suffix shown after the parameters of a variadic overload in messages.
 * @hime5 fu4.expression-functions.dots
 */
const DOTS: Readonly<Record<string, string>> = { true: "...", false: "" };

/** Renders an overload for error messages, such as join(array<string>, string) -> string. */
export const describeSignature = (sig: Signature): string => {
  const params = pipe(sig.params, Arr.map(describe), Arr.join(", "));
  return `${sig.name}(${params}${DOTS[String(sig.variadic)] ?? ""}) -> ${describe(sig.ret)}`;
};

/**
 * Syntax tree node kinds that are literal values known without running the workflow.
 * @hime5 fu4.expression-functions.literals
 */
const LITERALS = new Set(["null", "bool", "int", "float", "string"]);

/**
 * Tells whether an expression evaluates to the same value on every run, so its condition is
 * redundant.
 */
export const isConstant = (expr: Expr): boolean => {
  if (LITERALS.has(expr.type)) {
    return true;
  }
  if (expr.type === "not") {
    return isConstant(expr.operand);
  }
  if (expr.type === "compare" || expr.type === "logical") {
    return isConstant(expr.left) && isConstant(expr.right);
  }
  if (expr.type === "call") {
    return (
      pipe(
        expr.args,
        Arr.every((arg) => isConstant(arg)),
      ) &&
      Option.exists(
        signaturesOf(expr.callee),
        Arr.every((sig) => sig.constant),
      )
    );
  }
  return false;
};
