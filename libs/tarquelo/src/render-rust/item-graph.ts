import { Array, Match, Option, Predicate, pipe } from "effect";

import { within } from "#/render-rust/rust-type.ts";
import type { Field, Item, Ty } from "#/rust-item/index.ts";

/** @hime5 tarquelo.item-graph.place */
export type Place = Readonly<{ path: string; ty: Ty }>;

export const fieldsIn = (item: Item): readonly Field[] =>
  Match.value(item).pipe(
    Match.tagsExhaustive({
      Struct: ({ fields }) => fields,
      Tagged: ({ variants }) =>
        pipe(
          variants,
          Array.flatMap(({ fields }) => fields),
        ),
      Enumeration: () => [],
      Alias: () => [],
    }),
  );

export const placesOf = (item: Item): readonly Place[] => {
  const { name } = item;
  if (Predicate.isTagged(item, "Alias")) {
    return [{ path: name, ty: item.ty }];
  }
  return pipe(
    fieldsIn(item),
    Array.map(({ key, ty }) => ({ path: `${name}.${key}`, ty })),
  );
};

export const tysOf = (item: Item): readonly Ty[] =>
  pipe(
    placesOf(item),
    Array.flatMap(({ ty }) => within(ty)),
  );

export const namesIn = (tys: readonly Ty[]): readonly string[] =>
  pipe(
    tys,
    Array.filter((ty) => Predicate.isTagged(ty, "Named")),
    Array.map(({ name }) => name),
  );

const grown =
  (next: (name: string) => readonly string[]) =>
  (names: ReadonlySet<string>): ReadonlySet<string> => {
    const more = new Set([...names, ...pipe([...names], Array.flatMap(next))]);
    if (more.size === names.size) {
      return names;
    }
    return grown(next)(more);
  };

export const lookup = (items: readonly Item[]): ((name: string) => Option.Option<Item>) => {
  const byName = new Map(
    pipe(
      items,
      Array.map((item) => [item.name, item] as const),
    ),
  );
  return (name) => Option.fromNullishOr(byName.get(name));
};

/** @hime5 tarquelo.item-graph.reached */
export type Reached = (item: Item) => readonly Item[];

export const reachedIn = (items: readonly Item[]): Reached => {
  const find = lookup(items);
  const next = (name: string): readonly string[] =>
    pipe(find(name), Option.match({ onNone: () => [], onSome: (item) => namesIn(tysOf(item)) }));
  const all = grown(next);
  return (item) => {
    const direct = new Set(namesIn(tysOf(item)));
    return pipe([...all(direct)], Array.map(find), Array.getSomes);
  };
};
