import { Array as Arr, Option, Record as Rec, pipe } from "effect";

import type { ExprType, ObjectType, Props } from "./types.ts";

/** Tells whether a value of one inferred type may be used where the other type is expected. */
export type Assignable = (type: ExprType) => (other: ExprType) => boolean;

/** Tells whether every property type of an object passes a check. */
const allOf =
  (props: Props) =>
  (test: (type: ExprType) => boolean): boolean =>
    pipe(Rec.values(props), Arr.every(test));

/** Checks that each property of the other object has a compatible property in this one. */
const strictInto =
  (recurse: Assignable) =>
  (mine: ObjectType, other: ObjectType): boolean =>
    pipe(
      Rec.toEntries(other.props),
      Arr.every(([name, right]) =>
        Option.exists(Rec.get(mine.props, name), (left) => recurse(left)(right)),
      ),
    );

/**
 * Checks object compatibility through the value types of undeclared properties or property by
 * property.
 */
const objectInto =
  (recurse: Assignable) =>
  (mine: ObjectType, other: ObjectType): boolean => {
    if (Option.isSome(mine.mapped) && Option.isSome(other.mapped)) {
      return recurse(mine.mapped.value)(other.mapped.value);
    }
    if (Option.isSome(mine.mapped)) {
      return allOf(other.props)(recurse(mine.mapped.value));
    }
    if (Option.isSome(other.mapped)) {
      const theirs = other.mapped.value;
      return allOf(mine.props)((type) => recurse(type)(theirs));
    }
    return strictInto(recurse)(mine, other);
  };

/**
 * Scalar kinds that each scalar kind accepts, where a string also accepts a number.
 * @hime5 fu4.expression-assign.scalars
 */
const SCALARS: Readonly<Record<string, readonly string[]>> = {
  null: ["null"],
  number: ["number"],
  string: ["string", "number"],
};

/**
 * Decides type compatibility for expression checks, treating any and bool as accepting everything.
 */
export const assignable: Assignable = (type) => (other) => {
  if (type.kind === "any" || type.kind === "bool" || other.kind === "any") {
    return true;
  }
  if (type.kind === "object") {
    return other.kind === "object" && objectInto(assignable)(type, other);
  }
  if (type.kind === "array") {
    return other.kind === "array" && assignable(type.elem)(other.elem);
  }
  return Option.exists(Rec.get(SCALARS, type.kind), Arr.contains<string>(other.kind));
};
