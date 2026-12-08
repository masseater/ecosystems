import { Option, pipe } from "effect";

import type { Expr } from "#/presets/expression/ast.ts";
import { ANY, describe, propertyOf } from "#/presets/expression/types.ts";
import type { ExprType, ObjectType } from "#/presets/expression/types.ts";
import { quote } from "#/presets/text/index.ts";

import type { Scope } from "./scope.ts";

/**
 * An index expression being checked, with its operand, its index and the type the index evaluated
 * to.
 */
interface Access {
  readonly expr: Expr;
  readonly index: Expr;
  readonly key: ExprType;
}

/**
 * Reports an index whose type cannot select from the operand and gives up with the any type so
 * checking continues.
 */
const wrongKey = (scope: Scope, access: Access, what: string): ExprType => {
  scope.fail(access.index, `${what} but got ${quote(describe(access.key))}`);
  return ANY;
};

/**
 * Resolves a string literal index against an object's declared properties, reporting a property the
 * object does not define; a computed key falls back to the object's mapped element type.
 */
const literalProperty = (scope: Scope, access: Access, object: ObjectType): ExprType => {
  if (access.index.type !== "string") {
    return Option.getOrElse(object.mapped, () => ANY);
  }
  const name = access.index.value;
  return pipe(
    propertyOf(name)(object),
    Option.getOrElse(() => {
      scope.fail(
        access.expr,
        `property ${quote(name)} is not defined in object type ${describe(object)}`,
      );
      return ANY;
    }),
  );
};

/** Types indexing into an object, which accepts only string keys. */
const fromObject = (scope: Scope, access: Access, object: ObjectType): ExprType => {
  if (access.key.kind === "any") {
    return ANY;
  }
  if (access.key.kind === "string") {
    return literalProperty(scope, access, object);
  }
  return wrongKey(scope, access, "property access of object must be type of string");
};

/**
 * Types an index access by what is being indexed: arrays need number keys, objects need string
 * keys, and anything else is reported.
 */
const fromOperand = (scope: Scope, access: Access, operand: ExprType): ExprType => {
  if (operand.kind === "any") {
    return ANY;
  }
  if (operand.kind === "array") {
    if (access.key.kind === "any" || access.key.kind === "number") {
      return operand.elem;
    }
    return wrongKey(scope, access, "index access of array must be type of number");
  }
  if (operand.kind === "object") {
    return fromObject(scope, access, operand);
  }
  scope.fail(
    access.expr,
    `index access operand must be type of object or array but got ${quote(describe(operand))}`,
  );
  return ANY;
};

/** Type checker for the bracket index syntax of a workflow expression. */
export const checkIndex =
  (scope: Scope) =>
  (expr: Expr, operand: Expr, index: Expr): ExprType => {
    const key = scope.check(index);
    return fromOperand(scope, { expr, index, key }, scope.check(operand));
  };
