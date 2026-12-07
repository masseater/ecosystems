import { Array, Effect, Match, Option, Predicate, pipe } from "effect";
import type { SchemaRepresentation } from "effect";

import { descriptionOf, field, lower, partsOf } from "#/rust-item/lower.ts";
import { distinct } from "#/rust-item/names.ts";
import type { Field, Item, UnsupportedSchema, Variant } from "#/rust-item/types.ts";

/** Schema representation a generated Rust item is built from. */
type Representation = SchemaRepresentation.Representation;

/** Struct-like schema representation with named properties. */
type Objects = SchemaRepresentation.Objects;

/** Rust item being produced, which fails when the schema cannot be expressed in Rust. */
type Built = Effect.Effect<Item, UnsupportedSchema>;

/** A named schema definition waiting to become a Rust item. */
type Entry = readonly [string, SchemaRepresentation.Representation];

/**
 * Fewest union members worth turning into an internally tagged Rust enum.
 * @hime5 node-repo.items.min-variants
 */
const MIN_VARIANTS = 2;

/** Replaces a schema reference by the definition it points at, when that definition is known. */
const resolve =
  (references: SchemaRepresentation.References) =>
  (representation: Representation): Representation =>
    Match.value(representation).pipe(
      Match.tag("Reference", ({ $ref }) =>
        pipe(
          Option.fromNullishOr(references[$ref]),
          Option.getOrElse(() => representation),
        ),
      ),
      Match.orElse(() => representation),
    );

/** Text of a schema that is a string literal, if it is one. */
const stringLiteral = (representation: Representation): Option.Option<string> =>
  Match.value(representation).pipe(
    Match.tag("Literal", ({ literal }) => Option.liftPredicate(literal, Predicate.isString)),
    Match.orElse(() => Option.none<string>()),
  );

/** Schema viewed as a struct with fixed properties, if it has no index signatures. */
const asObjects = (representation: Representation): Option.Option<Objects> =>
  Match.value(representation).pipe(
    Match.tag("Objects", (objects) =>
      Option.liftPredicate(objects, ({ indexSignatures }) =>
        Array.isReadonlyArrayEmpty(indexSignatures),
      ),
    ),
    Match.orElse(() => Option.none<Objects>()),
  );

/** Collects every value only when all options hold one. */
const allSome = <Value>(
  options: readonly Option.Option<Value>[],
): Option.Option<readonly Value[]> => {
  const values = Array.getSomes(options);
  return Option.liftPredicate(values, (found) => found.length === options.length);
};

/** Literal value a struct holds under a key, used to recognize a union discriminator. */
const tagValue =
  (key: string) =>
  (objects: Objects): Option.Option<string> =>
    pipe(
      objects.propertySignatures,
      Array.findFirst(({ name }) => name === key),
      Option.flatMap(({ type }) => stringLiteral(type)),
    );

/** Tells whether every union member holds a different literal under a key. */
const distinctTags =
  (members: readonly Objects[]) =>
  (key: string): boolean => {
    const tags = pipe(members, Array.map(tagValue(key)));
    return pipe(
      allSome(tags),
      Option.exists((values) => new Set(values).size === values.length),
    );
  };

/** Finds the property that tells union members apart, when the union has enough members. */
const discriminator = (members: readonly Objects[]): Option.Option<string> =>
  pipe(
    Array.head(members),
    Option.filter(() => members.length >= MIN_VARIANTS),
    Option.flatMap(({ propertySignatures }) =>
      pipe(
        propertySignatures,
        Array.map(({ name }) => name),
        Array.filter(Predicate.isString),
        Array.findFirst(distinctTags(members)),
      ),
    ),
  );

/** Renames fields whose Rust identifiers would collide so each one is unique. */
const withDistinctNames = (fields: readonly Field[]): readonly Field[] => {
  const names = pipe(
    fields,
    Array.map(({ rust }) => rust),
    distinct("_"),
  );
  return pipe(
    fields,
    Array.zipWith(names, (entry, rust) => ({ ...entry, rust })),
  );
};

/** Lowers the properties of a struct to Rust fields, leaving out the discriminator when given. */
const fieldsOf =
  (path: string, skip: Option.Option<string>) =>
  (objects: Objects): Effect.Effect<readonly Field[], UnsupportedSchema> =>
    pipe(
      objects.propertySignatures,
      Array.filter(({ name }) => !Option.contains(skip, name)),
      (items) => Effect.forEach(items, field(path), { concurrency: 1 }),
      Effect.map(withDistinctNames),
    );

/** Builds one tagged enum variant from a union member, keyed by its discriminator value. */
const variantOf =
  (path: string, tag: string) =>
  (member: Objects): Effect.Effect<Variant, UnsupportedSchema> =>
    pipe(
      fieldsOf(path, Option.some(tag))(member),
      Effect.map((fields) => ({
        value: pipe(
          tagValue(tag)(member),
          Option.getOrElse(() => tag),
        ),
        doc: descriptionOf(member),
        fields,
      })),
    );

/** Falls back to a Rust type alias for a definition that is not a struct or enum. */
const alias = ([name, representation]: Entry): Built =>
  pipe(
    lower(name)(representation),
    Effect.map((ty) => ({ _tag: "Alias", name, doc: descriptionOf(representation), ty }) as const),
  );

/** Builds an internally tagged Rust enum from a union of structs that share a discriminator. */
const tagged =
  ([name, representation]: Entry) =>
  (members: readonly Objects[]): Option.Option<Built> =>
    pipe(
      discriminator(members),
      Option.map((tag) =>
        pipe(
          members,
          (items) => Effect.forEach(items, variantOf(name, tag), { concurrency: 1 }),
          Effect.map((variants): Item => ({
            _tag: "Tagged",
            name,
            doc: descriptionOf(representation),
            tag,
            variants,
          })),
        ),
      ),
    );

/** Builds a unit Rust enum from string literals, when every member is one. */
const enumeration =
  ([name, representation]: Entry) =>
  (values: readonly Option.Option<string>[]): Option.Option<Built> =>
    pipe(
      allSome(values),
      Option.filter(Array.isReadonlyArrayNonEmpty),
      Option.map((literals) =>
        Effect.succeed<Item>({
          _tag: "Enumeration",
          name,
          doc: descriptionOf(representation),
          values: literals,
        }),
      ),
    );

/** Turns a union schema into a unit enum, tagged enum or alias, whichever fits. */
const unionItem =
  (references: SchemaRepresentation.References) =>
  (entry: Entry): Built => {
    const [, representation] = entry;
    const { members, nullable, undefinable } = partsOf(representation);
    const resolved = pipe(members, Array.map(resolve(references)));
    const objects = allSome(pipe(resolved, Array.map(asObjects)));
    const literals = pipe(members, Array.map(stringLiteral));
    const asTagged = (): Option.Option<Built> => pipe(objects, Option.flatMap(tagged(entry)));
    return pipe(
      Option.liftPredicate(members, () => !nullable && !undefinable),
      Option.flatMap(() => pipe(enumeration(entry)(literals), Option.orElse(asTagged))),
      Option.getOrElse(() => alias(entry)),
    );
  };

/** Turns a TypeScript enum schema into a unit Rust enum when all its values are strings. */
const enumItem =
  (entry: Entry) =>
  ({ enums }: SchemaRepresentation.Enum): Built => {
    const values = pipe(
      enums,
      Array.map(([, value]) => Option.liftPredicate(value, Predicate.isString)),
    );
    return pipe(
      enumeration(entry)(values),
      Option.getOrElse(() => alias(entry)),
    );
  };

/** Turns an object schema into a Rust struct, or an alias when it is not a plain struct. */
const structItem = (entry: Entry): Built => {
  const [name, representation] = entry;
  return pipe(
    asObjects(representation),
    Option.match({
      onNone: () => alias(entry),
      onSome: (objects) =>
        pipe(
          fieldsOf(name, Option.none())(objects),
          Effect.map((fields): Item => ({
            _tag: "Struct",
            name,
            doc: descriptionOf(representation),
            fields,
          })),
        ),
    }),
  );
};

/** Builds the Rust item of a named schema definition, choosing the item kind from the schema. */
export const itemOf =
  (references: SchemaRepresentation.References) =>
  (
    entry: readonly [string, SchemaRepresentation.Representation],
  ): Effect.Effect<Item, UnsupportedSchema> => {
    const [, representation] = entry;
    return Match.value(representation).pipe(
      Match.tag("Union", () => unionItem(references)(entry)),
      Match.tag("Enum", enumItem(entry)),
      Match.orElse(() => structItem(entry)),
    );
  };
