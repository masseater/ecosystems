import { Array, Effect, Match, Option, Predicate, pipe } from "effect";
import type { SchemaRepresentation } from "effect";

import { numberType } from "#/rust-item/integer.ts";
import { fieldIdentifier, snakeCase } from "#/rust-item/names.ts";
import {
  UnsupportedSchema,
  boxed,
  dictionary,
  json,
  list,
  named,
  optional,
  prim,
  tuple,
} from "#/rust-item/types.ts";
import type { Field, Ty } from "#/rust-item/types.ts";

/** Local shorthand for the Effect Schema representation node being lowered. */
type Representation = SchemaRepresentation.Representation;

/**
 * Result of turning a schema representation into a Rust type, failing when the schema has no Rust
 * form.
 */
export type Lowered = Effect.Effect<Ty, UnsupportedSchema>;

/**
 * Count of exactly one, used for unions with one non-absent member and arrays with one rest
 * element.
 * @hime5 node-repo.lower.single
 */
const SINGLE = 1;

/** Fails lowering at a schema path with the reason the schema cannot become Rust. */
const refuse =
  (path: string) =>
  (reason: string): Lowered =>
    Effect.fail(UnsupportedSchema.make({ path, reason }));

/** Recognizes a null member of a union, which makes the Rust type nullable. */
const isNull = (representation: Representation): boolean =>
  Predicate.isTagged(representation, "Null");

/** Recognizes an undefined or void member of a union, which makes the field optional. */
const isUndefined = (representation: Representation): boolean =>
  Predicate.isTagged(representation, "Undefined") || Predicate.isTagged(representation, "Void");

/** Recognizes a union member that stands for a missing value rather than data. */
const isAbsent = (representation: Representation): boolean =>
  isNull(representation) || isUndefined(representation);

/** A union split into its data members and whether it also admits null or undefined. */
export interface Parts {
  readonly members: readonly SchemaRepresentation.Representation[];
  readonly nullable: boolean;
  readonly undefinable: boolean;
}

/**
 * Splits a representation into its non-absent members and nullability flags, treating a non-union
 * as its own single member.
 */
export const partsOf = (representation: SchemaRepresentation.Representation): Parts =>
  Match.value(representation).pipe(
    Match.tag("Union", ({ types }) => ({
      members: pipe(types, Array.filter(Predicate.not(isAbsent))),
      nullable: pipe(types, Array.some(isNull)),
      undefinable: pipe(types, Array.some(isUndefined)),
    })),
    Match.orElse(() => ({ members: [representation], nullable: false, undefinable: false })),
  );

/** Makes a Rust type an Option without nesting one Option inside another. */
const wrapOptional = (ty: Ty): Ty =>
  Match.value(ty).pipe(
    Match.tag("Optional", () => ty),
    Match.orElse(() => optional(ty)),
  );

/** Wraps a type in Option only when the value may be missing. */
const optionalWhen =
  (absent: boolean) =>
  (ty: Ty): Ty =>
    Match.value(absent).pipe(
      Match.when(true, () => wrapOptional(ty)),
      Match.orElse(() => ty),
    );

/**
 * Maps a literal value to the Rust primitive of its kind, refusing bigints that JSON cannot carry.
 */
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

/** Signature of the recursive lowering step that maps a representation at a path to a Rust type. */
export type Lower = (
  path: string,
) => (representation: SchemaRepresentation.Representation) => Lowered;

/**
 * Explanation given when an anonymous union cannot become a Rust type, naming the unions that do
 * become enums.
 * @hime5 node-repo.lower.union-reason
 */
const UNION_REASON =
  "only an identified union of string literals, or of structs sharing a literal tag, becomes a Rust enum";

/**
 * Lowers a union that is one type plus null or undefined into an optional Rust type and refuses any
 * other union.
 */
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

/**
 * Lowers a record with only an index signature into a Rust map and refuses anonymous structs, which
 * need an identifier.
 */
const objects =
  (path: string, lower: Lower) =>
  (object: SchemaRepresentation.Objects): Lowered =>
    pipe(
      Array.head(object.indexSignatures),
      Option.filter(() => Array.isReadonlyArrayEmpty(object.propertySignatures)),
      Option.match({
        onNone: () => refuse(path)("a struct needs an identifier"),
        onSome: ({ parameter, type }) =>
          pipe(
            Effect.all([lower(`${path}[key]`)(parameter), lower(`${path}[]`)(type)], {
              concurrency: 1,
            }),
            Effect.map(dictionary),
          ),
      }),
    );

/** Recognizes a variable-length array with one element type. */
const isList = ({ elements, rest }: SchemaRepresentation.Arrays): boolean =>
  Array.isReadonlyArrayEmpty(elements) && rest.length === SINGLE;

/** Recognizes a fixed-length array with only positional elements. */
const isTuple = ({ elements, rest }: SchemaRepresentation.Arrays): boolean =>
  Array.isReadonlyArrayEmpty(rest) && Array.isReadonlyArrayNonEmpty(elements);

/** Lowers a list into a Rust Vec and a fixed array into a tuple, refusing mixed shapes. */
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
      Match.orElse(() => refuse(path)("only arrays and fixed tuples are supported")),
    );

/**
 * Turns any schema representation into the Rust type that carries the same JSON, or fails with the
 * path and reason it cannot.
 */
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

/** Reads the description annotation of a schema node, if it has one. */
export const descriptionOf = (value: unknown): Option.Option<string> =>
  pipe(
    Option.liftPredicate(value, Predicate.hasProperty("annotations")),
    Option.flatMapNullishOr(({ annotations }) => annotations),
    Option.filter(Predicate.hasProperty("description")),
    Option.map(({ description }) => description),
    Option.filter(Predicate.isString),
  );

/**
 * Finds the doc text of a struct field, preferring the property's own annotation over its type's.
 */
const fieldDescription = (
  signature: SchemaRepresentation.PropertySignature,
): Option.Option<string> =>
  pipe(
    descriptionOf(signature),
    Option.orElse(() => descriptionOf(signature.type)),
  );

/**
 * Builds a Rust field for a string-keyed property, choosing its snake_case name, optionality and
 * whether to skip None on output.
 */
const keyedField =
  (path: string, signature: SchemaRepresentation.PropertySignature) =>
  (key: string): Effect.Effect<Field, UnsupportedSchema> => {
    const { nullable, undefinable } = partsOf(signature.type);
    const absent = signature.isOptional || undefinable;
    return pipe(
      lower(`${path}.${key}`)(signature.type),
      Effect.map((ty) => ({
        rust: fieldIdentifier(snakeCase(key)),
        key,
        ty: optionalWhen(absent)(ty),
        skipNone: absent && !nullable,
        doc: fieldDescription(signature),
      })),
    );
  };

/** Turns a property signature into a Rust field, refusing symbol keys. */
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
