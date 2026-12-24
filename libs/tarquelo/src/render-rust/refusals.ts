import { Array, Match, Option, Predicate, pipe } from "effect";

import { UnsupportedSchema } from "#/refuse-schema/index.ts";
import { constantName } from "#/render-rust/constants.ts";
import { lookup, placesOf, reachedIn } from "#/render-rust/item-graph.ts";
import type { Place, Reached } from "#/render-rust/item-graph.ts";
import type { Rendering } from "#/render-rust/rendering.ts";
import { within } from "#/render-rust/rust-type.ts";
import { isRustIdentifier, isTypeName } from "#/rust-item/index.ts";
import type { Constant, Item, Ty } from "#/rust-item/index.ts";

import { shortName } from "./rust-text.ts";

/** @hime5 tarquelo.refusals.refused */
type Refused = Readonly<{ path: string; reason: string }>;

/** @hime5 tarquelo.refusals.integers */
const INTEGERS = new Set(["i32", "i64", "u32", "u64"]);

/** @hime5 tarquelo.refusals.text */
const TEXT = "String";

const nameOf = ({ name }: Readonly<{ name: string }>): string => name;

const badNames = ({ items, derive }: Rendering): readonly Refused[] => {
  const taken = new Set(pipe(derive, Array.map(shortName)));
  return pipe(
    items,
    Array.map(nameOf),
    Array.filter((name) => !isTypeName(name) || taken.has(name)),
    Array.map((path) => ({
      path,
      reason: "the identifier is not a name that a type can have in the generated Rust",
    })),
  );
};

const repeated = (constants: readonly Constant[]): ((constant: Constant) => boolean) => {
  const names = pipe(constants, Array.map(constantName));
  return (constant) => names.indexOf(constantName(constant)) !== constants.indexOf(constant);
};

const badConstants = ({ constants }: Rendering): readonly Refused[] => {
  const isRepeated = repeated(constants);
  return pipe(
    constants,
    Array.flatMap((constant) =>
      Match.value(constant).pipe(
        Match.when(
          (each: Constant) => !isRustIdentifier(constantName(each)),
          () => ["the name does not become a Rust constant"],
        ),
        Match.when(isRepeated, () => ["another constant becomes the same Rust constant"]),
        Match.when(
          ({ value }: Constant) => Predicate.isNumber(value) && !Number.isFinite(value),
          () => ["NaN and the infinities have no literal"],
        ),
        Match.orElse(() => []),
        Array.map((reason) => ({ path: constant.name, reason })),
      ),
    ),
  );
};

const endlessAliases = ({ items, imported }: Rendering): readonly Refused[] => {
  const aliases = pipe([...items, ...imported], Array.filter(Predicate.isTagged("Alias")));
  const reached = reachedIn(aliases);
  return pipe(
    aliases,
    Array.filter((alias) => pipe(reached(alias), Array.map(nameOf), Array.contains(alias.name))),
    Array.map(({ name }) => ({
      path: name,
      reason: "a recursive type needs a struct or a tagged union in the circle",
    })),
  );
};

/** @hime5 tarquelo.refusals.key-name */
type KeyName = (key: Ty) => string;

const keyNameIn = (items: readonly Item[]): KeyName => {
  const find = lookup(items);
  const nameOfItem =
    (keyName: KeyName) =>
    (item: Item): string =>
      Match.value(item).pipe(
        Match.tag("Alias", ({ ty }) => keyName(ty)),
        Match.tag("Enumeration", () => TEXT),
        Match.orElse(({ _tag }) => _tag),
      );
  const keyName: KeyName = (key) =>
    Match.value(key).pipe(
      Match.tag("Prim", nameOf),
      Match.tag("Named", ({ name }) =>
        pipe(
          find(name),
          Option.map(nameOfItem(keyName)),
          Option.getOrElse(() => TEXT),
        ),
      ),
      Match.orElse(({ _tag }) => _tag),
    );
  return keyName;
};

const hasKey =
  (isWanted: Predicate.Predicate<string>, keyName: KeyName) =>
  ({ ty }: Place): boolean =>
    pipe(
      within(ty),
      Array.filter((part) => Predicate.isTagged(part, "Dictionary")),
      Array.some(({ key }) => isWanted(keyName(key))),
    );

const badKeys =
  (keyName: KeyName) =>
  ({ items }: Rendering): readonly Refused[] =>
    pipe(
      items,
      Array.flatMap(placesOf),
      Array.filter(hasKey((name) => name !== TEXT && !INTEGERS.has(name), keyName)),
      Array.map(({ path }) => ({
        path,
        reason: "the keys of a record must be strings or whole numbers",
      })),
    );

const numberedInUnions =
  (reached: Reached, keyName: KeyName) =>
  ({ items }: Rendering): readonly Refused[] =>
    pipe(
      items,
      Array.filter(Predicate.isTagged("Tagged")),
      Array.filter((union) =>
        pipe(
          [union, ...reached(union)],
          Array.flatMap(placesOf),
          Array.some(hasKey((name) => INTEGERS.has(name), keyName)),
        ),
      ),
      Array.map(({ name }) => ({
        path: name,
        reason: "serde cannot read a record with number keys inside a tagged union",
      })),
    );

export const refusalIn = (rendering: Rendering): Option.Option<UnsupportedSchema> => {
  const all = [...rendering.items, ...rendering.imported];
  const keyName = keyNameIn(all);
  const aliases = endlessAliases(rendering);
  const keyed = (): readonly Refused[] => [
    ...badKeys(keyName)(rendering),
    ...numberedInUnions(reachedIn(all), keyName)(rendering),
  ];
  return pipe(
    [...badNames(rendering), ...badConstants(rendering), ...aliases],
    Array.match({ onEmpty: keyed, onNonEmpty: (refused): readonly Refused[] => refused }),
    Array.head,
    Option.map((refused) => UnsupportedSchema.make(refused)),
  );
};
