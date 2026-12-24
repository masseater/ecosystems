import { Array, Effect, Match, Option, Predicate, pipe } from "effect";
import type { SchemaRepresentation } from "effect";

import { UnsupportedSchema } from "#/refuse-schema/index.ts";
import { numberType } from "#/rust-item/integer.ts";
import { fieldIdentifier, snakeCase } from "#/rust-item/names.ts";
import { boxed, dictionary, json, list, named, optional, prim, tuple } from "#/rust-item/types.ts";
import type { Field, Ty } from "#/rust-item/types.ts";

/** @hime5 tarquelo.lower.representation */
type Representation = SchemaRepresentation.Representation;

/** @hime5 tarquelo.lower.lowered */
export type Lowered = Effect.Effect<Ty, UnsupportedSchema>;

/** @hime5 tarquelo.lower.single */
const SINGLE = 1;

const refuse =
  (path: string) =>
  (reason: string): Lowered =>
    Effect.fail(UnsupportedSchema.make({ path, reason }));

const isNull = (representation: Representation): boolean =>
  Predicate.isTagged(representation, "Null");

const isUndefined = (representation: Representation): boolean =>
  Predicate.isTagged(representation, "Undefined") || Predicate.isTagged(representation, "Void");

const isAbsent = (representation: Representation): boolean =>
  isNull(representation) || isUndefined(representation);

/** @hime5 tarquelo.lower.parts */
export interface Parts {
  readonly members: readonly SchemaRepresentation.Representation[];
  readonly nullable: boolean;
  readonly undefinable: boolean;
}

export const partsOf = (representation: SchemaRepresentation.Representation): Parts =>
  Match.value(representation).pipe(
    Match.tag("Union", ({ types }) => ({
      members: pipe(types, Array.filter(Predicate.not(isAbsent))),
      nullable: pipe(types, Array.some(isNull)),
      undefinable: pipe(types, Array.some(isUndefined)),
    })),
    Match.orElse(() => ({ members: [representation], nullable: false, undefinable: false })),
  );

const wrapOptional = (ty: Ty): Ty =>
  Match.value(ty).pipe(
    Match.tag("Optional", () => ty),
    Match.orElse(() => optional(ty)),
  );

const optionalWhen =
  (absent: boolean) =>
  (ty: Ty): Ty =>
    Match.value(absent).pipe(
      Match.when(true, () => wrapOptional(ty)),
      Match.orElse(() => ty),
    );

const literal =
  (path: string) =>
  (value: string | number | boolean | bigint): Lowered =>
    Match.value(value).pipe(
      Match.when(Predicate.isString, () => Effect.succeed(prim("String"))),
      Match.when(Predicate.isBoolean, () => Effect.succeed(prim("bool"))),
      Match.when(Number.isInteger, () => Effect.succeed(prim("i64"))),
      Match.when(Predicate.isNumber, () => Effect.succeed(prim("f64"))),
      Match.orElse(() => refuse(path)("bigint literals have no JSON form")),
    );

/** @hime5 tarquelo.lower.lower */
export type Lower = (
  path: string,
) => (representation: SchemaRepresentation.Representation) => Lowered;

/** @hime5 tarquelo.lower.union-reason */
const UNION_REASON =
  "only an identified union of string literals, or of structs sharing a literal tag, becomes a Rust enum";

const union =
  (path: string, lower: Lower) =>
  (representation: Representation): Lowered => {
    const { members, nullable, undefinable } = partsOf(representation);
    return pipe(
      Option.liftPredicate(members, (all) => all.length === SINGLE),
      Option.flatMap(Array.head),
      Option.match({
        onNone: () => refuse(path)(UNION_REASON),
        onSome: (only) =>
          pipe(lower(path)(only), Effect.map(optionalWhen(nullable || undefinable))),
      }),
    );
  };

const isRecord = ({ indexSignatures, propertySignatures }: SchemaRepresentation.Objects): boolean =>
  indexSignatures.length === SINGLE && Array.isReadonlyArrayEmpty(propertySignatures);

const structReason = ({ indexSignatures }: SchemaRepresentation.Objects): string =>
  Match.value(Array.isReadonlyArrayEmpty(indexSignatures)).pipe(
    Match.when(true, () => "a struct needs an identifier"),
    Match.orElse(() => "a struct with a record in it, or two records in one, has no Rust type"),
  );

const objects =
  (path: string, lower: Lower) =>
  (object: SchemaRepresentation.Objects): Lowered =>
    pipe(
      Option.liftPredicate(object, isRecord),
      Option.flatMap(({ indexSignatures }) => Array.head(indexSignatures)),
      Option.match({
        onNone: () => refuse(path)(structReason(object)),
        onSome: ({ parameter, type }) =>
          pipe(
            Effect.all([lower(`${path}[key]`)(parameter), lower(`${path}[]`)(type)], {
              concurrency: 1,
            }),
            Effect.map(dictionary),
          ),
      }),
    );

const isList = ({ elements, rest }: SchemaRepresentation.Arrays): boolean =>
  Array.isReadonlyArrayEmpty(elements) && rest.length === SINGLE;

const isTuple = ({ elements, rest }: SchemaRepresentation.Arrays): boolean =>
  Array.isReadonlyArrayEmpty(rest) &&
  Array.isReadonlyArrayNonEmpty(elements) &&
  pipe(
    elements,
    Array.every(({ isOptional }) => !isOptional),
  );

const arrays =
  (path: string, lower: Lower) =>
  (array: SchemaRepresentation.Arrays): Lowered =>
    Match.value(array).pipe(
      Match.when(isList, ({ rest }) =>
        pipe(
          Array.head(rest),
          Option.match({
            onNone: () => refuse(path)("an array needs an element type"),
            onSome: (element) => pipe(lower(`${path}[]`)(element), Effect.map(list)),
          }),
        ),
      ),
      Match.when(isTuple, ({ elements }) =>
        pipe(
          elements,
          (items) =>
            Effect.forEach(items, ({ type }, index) => lower(`${path}[${index}]`)(type), {
              concurrency: 1,
            }),
          Effect.map(tuple),
        ),
      ),
      Match.orElse(() => refuse(path)("only arrays and tuples of a fixed length are supported")),
    );

export const lower: Lower = (path) => (representation) =>
  Match.value(representation).pipe(
    Match.tagsExhaustive({
      Reference: ({ $ref }) => Effect.succeed(named($ref)),
      String: () => Effect.succeed(prim("String")),
      TemplateLiteral: () => Effect.succeed(prim("String")),
      Boolean: () => Effect.succeed(prim("bool")),
      Number: ({ checks }) => Effect.succeed(prim(numberType(checks))),
      Unknown: () => Effect.succeed(json),
      Any: () => Effect.succeed(json),
      ObjectKeyword: () => Effect.succeed(json),
      Literal: ({ literal: value }) => literal(path)(value),
      Suspend: ({ thunk }) => pipe(lower(path)(thunk), Effect.map(boxed)),
      Union: union(path, lower),
      Objects: objects(path, lower),
      Arrays: arrays(path, lower),
      Enum: () => refuse(path)("an enum needs an identifier"),
      Declaration: () => refuse(path)("a declaration has no wire form"),
      Null: () => refuse(path)("null alone has no Rust type"),
      Undefined: () => refuse(path)("undefined alone has no Rust type"),
      Void: () => refuse(path)("void has no Rust type"),
      Never: () => refuse(path)("never has no Rust type"),
      BigInt: () => refuse(path)("bigint has no JSON form"),
      Symbol: () => refuse(path)("symbol has no JSON form"),
      UniqueSymbol: () => refuse(path)("symbol has no JSON form"),
    }),
  );

export const descriptionOf = (value: unknown): Option.Option<string> =>
  pipe(
    Option.liftPredicate(value, Predicate.hasProperty("annotations")),
    Option.flatMapNullishOr(({ annotations }) => annotations),
    Option.filter(Predicate.hasProperty("description")),
    Option.map(({ description }) => description),
    Option.filter(Predicate.isString),
  );

const fieldDescription = (
  signature: SchemaRepresentation.PropertySignature,
): Option.Option<string> =>
  pipe(
    descriptionOf(signature),
    Option.orElse(() => descriptionOf(signature.type)),
  );

const fieldType =
  ({ isOptional, nullable }: Readonly<{ isOptional: boolean; nullable: boolean }>) =>
  (ty: Ty): Ty => {
    if (isOptional && nullable) {
      return optional(ty);
    }
    return optionalWhen(isOptional)(ty);
  };

const keyedField =
  (path: string, signature: SchemaRepresentation.PropertySignature) =>
  (key: string): Effect.Effect<Field, UnsupportedSchema> => {
    const { nullable } = partsOf(signature.type);
    return pipe(
      lower(`${path}.${key}`)(signature.type),
      Effect.map((ty) => ({
        rust: fieldIdentifier(snakeCase(key)),
        key,
        ty: fieldType({ isOptional: signature.isOptional, nullable })(ty),
        skipNone: signature.isOptional,
        doc: fieldDescription(signature),
      })),
    );
  };

export const field =
  (path: string) =>
  (signature: SchemaRepresentation.PropertySignature): Effect.Effect<Field, UnsupportedSchema> =>
    pipe(
      Option.liftPredicate(signature.name, Predicate.isString),
      Option.match({
        onNone: () =>
          Effect.fail(
            UnsupportedSchema.make({ path, reason: "only string keys can become Rust fields" }),
          ),
        onSome: keyedField(path, signature),
      }),
    );
