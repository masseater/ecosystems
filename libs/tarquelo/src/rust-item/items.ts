import { Array, Effect, Match, Option, Predicate, pipe } from "effect";
import type { SchemaRepresentation } from "effect";

import type { UnsupportedSchema } from "#/refuse-schema/index.ts";
import { descriptionOf, field, lower, partsOf } from "#/rust-item/lower.ts";
import { distinct } from "#/rust-item/names.ts";
import type { Field, Item, Variant } from "#/rust-item/types.ts";

/** @hime5 tarquelo.items.representation */
type Representation = SchemaRepresentation.Representation;

/** @hime5 tarquelo.items.objects */
type Objects = SchemaRepresentation.Objects;

/** @hime5 tarquelo.items.built */
type Built = Effect.Effect<Item, UnsupportedSchema>;

/** @hime5 tarquelo.items.entry */
type Entry = readonly [string, SchemaRepresentation.Representation];

/** @hime5 tarquelo.items.min-variants */
const MIN_VARIANTS = 2;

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

const stringLiteral = (representation: Representation): Option.Option<string> =>
  Match.value(representation).pipe(
    Match.tag("Literal", ({ literal }) => Option.liftPredicate(literal, Predicate.isString)),
    Match.orElse(() => Option.none<string>()),
  );

const asObjects = (representation: Representation): Option.Option<Objects> =>
  Match.value(representation).pipe(
    Match.tag("Objects", (objects) =>
      Option.liftPredicate(objects, ({ indexSignatures }) =>
        Array.isReadonlyArrayEmpty(indexSignatures),
      ),
    ),
    Match.orElse(() => Option.none<Objects>()),
  );

const allSome = <Value>(
  options: readonly Option.Option<Value>[],
): Option.Option<readonly Value[]> => {
  const values = Array.getSomes(options);
  return Option.liftPredicate(values, (found) => found.length === options.length);
};

const tagValue =
  (key: string) =>
  (objects: Objects): Option.Option<string> =>
    pipe(
      objects.propertySignatures,
      Array.findFirst(({ name, isOptional }) => name === key && !isOptional),
      Option.flatMap(({ type }) => stringLiteral(type)),
    );

const distinctTags =
  (members: readonly Objects[]) =>
  (key: string): boolean => {
    const tags = pipe(members, Array.map(tagValue(key)));
    return pipe(
      allSome(tags),
      Option.exists((values) => new Set(values).size === values.length),
    );
  };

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

const fieldsOf =
  (path: string, skip: Option.Option<string>) =>
  (objects: Objects): Effect.Effect<readonly Field[], UnsupportedSchema> =>
    pipe(
      objects.propertySignatures,
      Array.filter(({ name }) => !Option.contains(skip, name)),
      (items) => Effect.forEach(items, field(path), { concurrency: 1 }),
      Effect.map(withDistinctNames),
    );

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

const alias = ([name, representation]: Entry): Built =>
  pipe(
    lower(name)(representation),
    Effect.map((ty) => ({ _tag: "Alias", name, doc: descriptionOf(representation), ty }) as const),
  );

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
