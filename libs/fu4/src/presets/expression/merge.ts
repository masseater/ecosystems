import { Array as Arr, Option, Record as Rec, pipe } from "effect";

import { ANY, STRING, arrayOf, isLoose, objectOf, sortedNames } from "./types.ts";
import type { ArrayType, ExprType, ObjectType } from "./types.ts";

/** Combines two inferred expression types into the narrowest type that covers both. */
export type Merge = (type: ExprType) => (other: ExprType) => ExprType;

/**
 * Scalar kinds that combine with each other into a string, since GitHub Actions coerces them to
 * text.
 * @hime5 fu4.expression-merge.stringy
 */
const STRINGY: Readonly<Record<string, readonly string[]>> = {
  number: ["string"],
  bool: ["string"],
  string: ["string", "number", "bool"],
};

/** Combines the value types that two objects allow for properties they do not declare. */
const mergedMapped =
  (recurse: Merge) =>
  (mine: ObjectType, other: ObjectType): Option.Option<ExprType> =>
    Option.match(mine.mapped, {
      onNone: () => other.mapped,
      onSome: (own) =>
        pipe(
          other.mapped,
          Option.map(recurse(own)),
          Option.orElse(() => mine.mapped),
        ),
    });

/**
 * Combines one property type of the other object with the same property of this object, when
 * present.
 */
const mergedProp =
  (recurse: Merge) =>
  (mine: ObjectType, name: string, right: ExprType): ExprType =>
    Option.match(Rec.get(mine.props, name), {
      onNone: () => right,
      onSome: (left) => recurse(left)(right),
    });

/** Unifies two object types property by property, letting loose objects absorb empty ones. */
const mergeObjects =
  (recurse: Merge) =>
  (mine: ObjectType, other: ObjectType): ExprType => {
    if (Rec.isEmptyRecord(mine.props) && isLoose(other)) {
      return other;
    }
    if (Rec.isEmptyRecord(other.props) && isLoose(mine)) {
      return mine;
    }
    const names = sortedNames(other.props);
    const added = pipe(
      names,
      Arr.filter((name) => !Rec.has(mine.props, name)),
    );
    const props = pipe(
      names,
      Arr.map((name): [string, ExprType] => [
        name,
        mergedProp(recurse)(mine, name, other.props[name] ?? ANY),
      ]),
      Rec.fromEntries,
    );
    const mapped = Arr.reduce(added, mergedMapped(recurse)(mine, other), (current, name) =>
      pipe(
        current,
        Option.map((found) => recurse(found)(other.props[name] ?? ANY)),
      ),
    );
    return objectOf({ ...mine.props, ...props })(mapped);
  };

/**
 * Unifies two array types by unifying their element types, keeping any when either side is untyped.
 */
const mergeArrays =
  (recurse: Merge) =>
  (mine: ArrayType, other: ArrayType): ExprType => {
    if (mine.elem.kind === "any") {
      return mine;
    }
    if (other.elem.kind === "any") {
      return other;
    }
    return arrayOf(recurse(mine.elem)(other.elem));
  };

/** Unifies two inferred types, falling back to string for mixed scalars and to any otherwise. */
export const merge: Merge = (type) => (other) => {
  if (type.kind === "object" && other.kind === "object") {
    return mergeObjects(merge)(type, other);
  }
  if (type.kind === "array" && other.kind === "array") {
    return mergeArrays(merge)(type, other);
  }
  if (type.kind === other.kind) {
    return type;
  }
  if (Option.exists(Rec.get(STRINGY, type.kind), Arr.contains<string>(other.kind))) {
    return STRING;
  }
  return ANY;
};

/** Unifies a list of inferred types into one, giving any for an empty list. */
export const mergeAll = (types: readonly ExprType[]): ExprType =>
  Arr.match(types, {
    onEmpty: () => ANY,
    onNonEmpty: ([first, ...rest]) => Arr.reduce(rest, first, (acc, type) => merge(acc)(type)),
  });
