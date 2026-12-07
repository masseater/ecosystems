import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import { assignable } from "#/presets/expression/assign.ts";
import type { Expr } from "#/presets/expression/ast.ts";
import { ANY, describe } from "#/presets/expression/types.ts";
import type { ExprType } from "#/presets/expression/types.ts";
import { ordinal, quote, sortedQuotes } from "#/presets/text/index.ts";

import { checkBuiltin } from "./check-builtin.ts";
import { FUNCTIONS, describeSignature, signaturesOf } from "./functions.ts";
import type { Signature } from "./functions.ts";
import type { Scope } from "./scope.ts";

/**
 * A function call in a workflow expression: the call node, the called function's name and its
 * argument nodes.
 */
export interface Call {
  readonly expr: Expr;
  readonly callee: string;
  readonly args: readonly Expr[];
}

/** A problem found while matching a call against one overload, with the node to report it at. */
interface Failure {
  readonly at: Expr;
  readonly message: string;
}

/**
 * Offset from a zero-based argument position to the one-based ordinal used in messages.
 * @hime5 fu4.check-call.ordinal-offset
 */
const NEXT = 1;

/**
 * Wording put before the parameter count in arity messages, keyed by whether the function is
 * variadic.
 * @hime5 fu4.check-call.at-least-wording
 */
const AT_LEAST: Readonly<Record<string, string>> = { true: "at least ", false: "" };

/**
 * Tells whether a call passes as many arguments as an overload accepts, allowing extra ones for a
 * variadic function.
 */
const arityOk = (sig: Signature, given: number): boolean => {
  if (sig.variadic) {
    return sig.params.length <= given;
  }
  return sig.params.length === given;
};

/**
 * Builds the report for a call whose argument count fits no overload, naming the expected count.
 */
const arityError = (call: Call, sig: Signature): Failure => ({
  at: call.expr,
  message: `number of arguments is wrong. function ${quote(describeSignature(sig))} takes ${AT_LEAST[String(sig.variadic)] ?? ""}${String(sig.params.length)} parameters but ${String(call.args.length)} arguments are given`,
});

/** Reports an argument whose type cannot be assigned to the parameter at its position. */
const mismatch =
  (call: Call, sig: Signature) =>
  ([index, param, arg]: readonly [number, ExprType, ExprType]): Option.Option<Failure> => {
    if (assignable(param)(arg)) {
      return Option.none();
    }
    return Option.some({
      at: call.args[index] ?? call.expr,
      message: `${ordinal(index + NEXT)} argument of function call is not assignable. ${quote(describe(arg))} cannot be assigned to ${quote(describe(param))}. called function type is ${quote(describeSignature(sig))}`,
    });
  };

/**
 * Finds the first reason a call does not match one overload, checking the argument count before
 * each argument type.
 */
const signatureError =
  (call: Call, types: readonly ExprType[]) =>
  (sig: Signature): Option.Option<Failure> => {
    if (!arityOk(sig, types.length)) {
      return Option.some(arityError(call, sig));
    }
    const last = Option.getOrElse(Arr.last(sig.params), () => ANY);
    return pipe(
      types,
      Arr.map((arg, index): readonly [number, ExprType, ExprType] => [
        index,
        sig.params[index] ?? last,
        arg,
      ]),
      Arr.findFirst((triple) => mismatch(call, sig)(triple)),
    );
  };

/**
 * Reports a call to a function that workflow expressions do not provide, listing the ones that
 * exist.
 */
const undefinedFunction = (scope: Scope, call: Call): ExprType => {
  scope.fail(
    call.expr,
    `undefined function ${quote(call.callee)}. available functions are ${sortedQuotes(Rec.keys(FUNCTIONS))}`,
  );
  return ANY;
};

/**
 * Picks the first overload the arguments match and types the call by its return, or reports every
 * overload's failure.
 */
const resolve = (scope: Scope, call: Call, signatures: readonly Signature[]): ExprType => {
  const types = pipe(
    call.args,
    Arr.map((arg) => scope.check(arg)),
  );
  const failures: Failure[] = [];
  for (const sig of signatures) {
    const failure = signatureError(call, types)(sig);
    if (Option.isNone(failure)) {
      return checkBuiltin(scope)({ ...call, lower: Str.toLowerCase(call.callee), ret: sig.ret });
    }
    failures.push(failure.value);
  }
  for (const failure of failures) {
    scope.fail(failure.at, failure.message);
  }
  return ANY;
};

/**
 * Type checker for function calls in a workflow expression, resolving the callee among the builtin
 * functions.
 */
export const checkCall =
  (scope: Scope) =>
  (call: Call): ExprType =>
    Option.match(signaturesOf(call.callee), {
      onNone: () => undefinedFunction(scope, call),
      onSome: (signatures) => resolve(scope, call, signatures),
    });
