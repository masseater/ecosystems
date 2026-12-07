import { assignable } from "#/presets/expression/assign.ts";
import type { CompareOp, Expr, LogicalOp } from "#/presets/expression/ast.ts";
import { merge } from "#/presets/expression/merge.ts";
import { BOOL, describe } from "#/presets/expression/types.ts";
import type { ExprType } from "#/presets/expression/types.ts";
import { quote } from "#/presets/text/index.ts";

import type { Scope } from "./scope.ts";

/** A binary operator expression with its operator and both operands. */
export interface Binary<Op> {
  readonly op: Op;
  readonly left: Expr;
  readonly right: Expr;
}

/**
 * Value kinds that are single primitive values.
 * @hime5 fu4.check-operators.scalar-kinds
 */
const SCALAR = new Set(["number", "bool", "string"]);

/**
 * Value kinds that hold other values.
 * @hime5 fu4.check-operators.container-kinds
 */
const CONTAINER = new Set(["object", "array"]);

/**
 * Left operand kinds that the ordering comparisons accept.
 * @hime5 fu4.check-operators.ordered-kinds
 */
const ORDERED = new Set(["any", "number", "string"]);

/**
 * Right operand kinds that cannot take part in an ordering comparison.
 * @hime5 fu4.check-operators.unordered-right-kinds
 */
const UNORDERED_RIGHT = new Set(["null", "bool", "object", "array"]);

/**
 * Comparison operators that test equality rather than order.
 * @hime5 fu4.check-operators.equality-ops
 */
const EQUALITY = new Set(["==", "!="]);

/**
 * Left operand kinds that can be equated with any value.
 * @hime5 fu4.check-operators.loose-kinds
 */
const LOOSE = new Set(["any", "null"]);

/**
 * Tells whether two value types may be tested for equality, rejecting a scalar against a container.
 */
const equalable = (left: ExprType, right: ExprType): boolean => {
  if (LOOSE.has(left.kind)) {
    return true;
  }
  if (SCALAR.has(left.kind)) {
    return !CONTAINER.has(right.kind);
  }
  if (left.kind === "object") {
    return right.kind === "object" || LOOSE.has(right.kind);
  }
  if (right.kind === "array" && left.kind === "array") {
    return equalable(left.elem, right.elem);
  }
  return LOOSE.has(right.kind);
};

/** Tells whether a comparison operator accepts its operand types. */
const comparable = (op: CompareOp, left: ExprType, right: ExprType): boolean => {
  if (EQUALITY.has(op)) {
    return equalable(left, right);
  }
  return ORDERED.has(left.kind) && !UNORDERED_RIGHT.has(right.kind);
};

/** Type checker for logical negation, which requires a boolean operand. */
export const checkNot =
  (scope: Scope) =>
  (expr: Expr, operand: Expr): ExprType => {
    const type = scope.check(operand);
    if (!assignable(BOOL)(type)) {
      scope.fail(
        expr,
        `type of operand of ! operator ${quote(describe(type))} is not assignable to type "bool"`,
      );
    }
    return BOOL;
  };

/**
 * Type checker for comparison operators, reporting operand types that cannot be compared and
 * yielding a boolean.
 */
export const checkCompare =
  (scope: Scope) =>
  (expr: Expr, compare: Binary<CompareOp>): ExprType => {
    const left = scope.check(compare.left);
    const right = scope.check(compare.right);
    if (!comparable(compare.op, left, right)) {
      scope.fail(
        expr,
        `${quote(describe(left))} value cannot be compared to ${quote(describe(right))} value with ${quote(compare.op)} operator`,
      );
    }
    return BOOL;
  };

/**
 * Types the operand of a logical operator that decides the result, looking through negation and
 * nested logic to the value actually returned.
 */
const narrowed =
  (scope: Scope) =>
  (expr: Expr, truthy: boolean): ExprType => {
    if (expr.type === "not") {
      return narrowed(scope)(expr.operand, !truthy);
    }
    if (expr.type !== "logical") {
      return scope.check(expr);
    }
    if ((expr.op === "&&") === truthy) {
      scope.check(expr.left);
      return scope.check(expr.right);
    }
    return merge(narrowed(scope)(expr.left, expr.op === "||"))(scope.check(expr.right));
  };

/**
 * Type checker for the and and or operators, whose result is the merged type of the operand values
 * they can return.
 */
export const checkLogical =
  (scope: Scope) =>
  (logical: Binary<LogicalOp>): ExprType => {
    const left = narrowed(scope)(logical.left, logical.op === "||");
    return merge(left)(scope.check(logical.right));
  };
