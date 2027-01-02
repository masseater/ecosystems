import { Array as Arr, Function as Fn, Option, Schema, pipe } from "effect";
import { IndexKind } from "tsrs/sync";
import type { Checker, Type } from "tsrs/sync";

import { schemaPropertyOf } from "./schema-type-properties.ts";
import type { LiteralValue, Vocabulary } from "./vocabulary.ts";

/** @hime5 repo-kit.values.minimum-set-size */
const MINIMUM_SET_SIZE = 2;

/** @hime5 repo-kit.values.json-string */
const JsonString = Schema.fromJsonString(Schema.String);

/** @hime5 repo-kit.values.data-first-arity */
const DATA_FIRST_ARITY = 2;

export const valueKey = (value: LiteralValue): string => `${typeof value}:${String(value)}`;

const literalValueOf = (type: Type): Option.Option<LiteralValue> => {
  if (type.isStringLiteralType() || type.isNumberLiteralType()) {
    return Option.some(type.value);
  }
  return Option.none();
};

export const literalValuesOf = (types: readonly Type[]): Option.Option<readonly LiteralValue[]> => {
  const values = pipe(
    types,
    Arr.map((member) => literalValueOf(member)),
    Arr.getSomes,
    Arr.dedupeWith((left, right) => valueKey(left) === valueKey(right)),
  );
  if (values.length !== types.length || values.length < MINIMUM_SET_SIZE) {
    return Option.none();
  }
  return Option.some(values);
};

export const literalUnionOf = (type: Type): Option.Option<readonly LiteralValue[]> => {
  if (!type.isUnionType()) {
    return Option.none();
  }
  return literalValuesOf(type.getTypes());
};

const elementTypeOf = (checker: Checker, type: Type): Option.Option<Type> => {
  if (!checker.isArrayLikeType(type)) {
    return Option.none();
  }
  return Option.fromUndefinedOr(checker.getIndexTypeOfType(type, IndexKind.Number));
};

export const schemaTypeOf =
  (checker: Checker) =>
  (type: Type): Option.Option<Type> =>
    pipe(
      schemaPropertyOf(checker)(type),
      Option.map(({ type: propertyType }) => propertyType),
    );

export const finiteValuesOf =
  (checker: Checker) =>
  (type: Type): Option.Option<readonly LiteralValue[]> =>
    literalUnionOf(type).pipe(
      Option.orElse(() => elementTypeOf(checker, type).pipe(Option.flatMap(literalUnionOf))),
      Option.orElse(() => schemaTypeOf(checker)(type).pipe(Option.flatMap(literalUnionOf))),
    );

export const objectValuesOf =
  (checker: Checker) =>
  (type: Type): Option.Option<readonly LiteralValue[]> =>
    literalValuesOf(checker.getTypeOfSymbol(checker.getPropertiesOfType(type)));

export const finiteOrObjectValuesOf =
  (checker: Checker) =>
  (type: Type): Option.Option<readonly LiteralValue[]> =>
    finiteValuesOf(checker)(type).pipe(Option.orElse(() => objectValuesOf(checker)(type)));

export const vocabularyOf =
  (checker: Checker) =>
  (type: Type): Option.Option<Vocabulary> => {
    if (!type.isUnionType()) {
      return Option.none();
    }
    const optionalIds = new Set([checker.getUndefinedType().id, checker.getNullType().id]);
    const members = pipe(
      type.getTypes(),
      Arr.filter((member) => !optionalIds.has(member.id)),
    );
    const values = Arr.getSomes(
      pipe(
        members,
        Arr.map((member) => literalValueOf(member)),
      ),
    );
    if (values.length < MINIMUM_SET_SIZE) {
      return Option.none();
    }
    return Option.some({ values, admitsUnnamedValues: values.length !== members.length });
  };

export const isSubsetOf: {
  (superset: readonly LiteralValue[]): (subset: readonly LiteralValue[]) => boolean;
  (subset: readonly LiteralValue[], superset: readonly LiteralValue[]): boolean;
} = Fn.dual(
  DATA_FIRST_ARITY,
  (subset: readonly LiteralValue[], superset: readonly LiteralValue[]): boolean => {
    const held = new Set(
      pipe(
        superset,
        Arr.map((value) => valueKey(value)),
      ),
    );
    return pipe(
      subset,
      Arr.every((value) => held.has(valueKey(value))),
    );
  },
);

export const sameValues: {
  (right: readonly LiteralValue[]): (left: readonly LiteralValue[]) => boolean;
  (left: readonly LiteralValue[], right: readonly LiteralValue[]): boolean;
} = Fn.dual(
  DATA_FIRST_ARITY,
  (left: readonly LiteralValue[], right: readonly LiteralValue[]): boolean =>
    isSubsetOf(left, right) && isSubsetOf(right, left),
);

const valueText = (value: LiteralValue): string => {
  if (typeof value === "string") {
    return Option.getOrElse(Schema.encodeOption(JsonString)(value), () => value);
  }
  return String(value);
};

export const formatValues = (values: readonly LiteralValue[]): string =>
  pipe(values, Arr.map(valueText), Arr.join(" | "));
