import { Option, pipe } from "effect";
import type { AstNode } from "langium";

import type { Binding, Expression, Fn } from "#generated/langium/ast.ts";

import { problemAt } from "./problem.ts";
import type { From, Problem } from "./problem.ts";
import { fits, scalar, typeName, typeOfRef } from "./types.ts";
import type { Type } from "./types.ts";

/**
 * One place in the source where a value of a given type is required, along with the type actually
 * found.
 */
export interface Expected {
  readonly node: AstNode;
  readonly property: string;
  readonly wanted: Type;
  readonly actual: Type;
}

/** Type lookups and the reporter the statement checker relies on. */
export interface Context {
  readonly typeOf: From<Expression, Type>;
  readonly bindingType: From<Binding, Type>;
  readonly report: From<Problem, Type>;
}

/** Reports a required type that the actual type does not satisfy. */
export const mismatchOf: From<Expected, Option.Option<Problem>> = ({
  node,
  property,
  wanted,
  actual,
}) => {
  if (fits(wanted)(actual)) {
    return Option.none();
  }
  return Option.some(
    problemAt(node)(property)(`${typeName(wanted)} が要るところに ${typeName(actual)} があります`),
  );
};

/** Declared result type of a function, or none when it declares nothing. */
export const returnTypeOf: From<Fn, Type> = (fn) =>
  pipe(
    Option.fromNullishOr(fn.returns),
    Option.match({ onNone: () => scalar("none"), onSome: (returns) => typeOfRef(returns) }),
  );
