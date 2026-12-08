import { assignable } from "#/presets/expression/assign.ts";
import type { CompareOp, Expr, LogicalOp } from "#/presets/expression/ast.ts";
import { merge } from "#/presets/expression/merge.ts";
import { BOOL, describe } from "#/presets/expression/types.ts";
import type { ExprType } from "#/presets/expression/types.ts";
import { quote } from "#/presets/text/index.ts";

import { TOKEN } from "./ast.ts";
import type { Scope } from "./scope.ts";

export interface Binary<Op> {
  readonly op: Op;
  readonly left: Expr;
  readonly right: Expr;
}

/** @hime5 fu4.check-operators.scalar-kinds */
const SCALAR = new Set(["number", "bool", "string"]);

/** @hime5 fu4.check-operators.container-kinds */
const CONTAINER = new Set(["object", "array"]);

/** @hime5 fu4.check-operators.ordered-kinds */
const ORDERED = new Set(["any", "number", "string"]);

/** @hime5 fu4.check-operators.unordered-right-kinds */
const UNORDERED_RIGHT = new Set(["null", "bool", "object", "array"]);

/** @hime5 fu4.check-operators.equality-ops */
const EQUALITY = new Set(["==", "!="]);

/** @hime5 fu4.check-operators.loose-kinds */
const LOOSE = new Set(["any", "null"]);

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

const comparable = (op: CompareOp, left: ExprType, right: ExprType): boolean => {
  if (EQUALITY.has(op)) {
    return equalable(left, right);
  }
  return ORDERED.has(left.kind) && !UNORDERED_RIGHT.has(right.kind);
};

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

const narrowed =
  (scope: Scope) =>
  (expr: Expr, truthy: boolean): ExprType => {
    if (expr.type === "not") {
      return narrowed(scope)(expr.operand, !truthy);
    }
    if (expr.type !== "logical") {
      return scope.check(expr);
    }
    if ((expr.op === TOKEN.and) === truthy) {
      scope.check(expr.left);
      return scope.check(expr.right);
    }
    return merge(narrowed(scope)(expr.left, expr.op === TOKEN.or))(scope.check(expr.right));
  };

export const checkLogical =
  (scope: Scope) =>
  (logical: Binary<LogicalOp>): ExprType => {
    const left = narrowed(scope)(logical.left, logical.op === "||");
    return merge(left)(scope.check(logical.right));
  };
