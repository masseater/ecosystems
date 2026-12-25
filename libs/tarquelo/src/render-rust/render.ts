import { Array, Match, Option, Predicate, Record, String, pipe } from "effect";

import { constantLine, constantName } from "#/render-rust/constants.ts";
import { fieldsIn, namesIn, reachedIn, tysOf } from "#/render-rust/item-graph.ts";
import { PRESENT_LINES, nestsOption } from "#/render-rust/render-fields.ts";
import { itemLines } from "#/render-rust/render-items.ts";
import type { Rendering } from "#/render-rust/rendering.ts";
import { rustType, spectaType, takesNull } from "#/render-rust/rust-type.ts";
import type { AliasOf } from "#/render-rust/rust-type.ts";
import type { Field, Item, Ty } from "#/rust-item/index.ts";

import { PATH_SEPARATOR, shortName, when } from "./rust-text.ts";

/** @hime5 tarquelo.render.specta-type */
const SPECTA_TYPE = "specta::Type";

const isFloat = (ty: Ty): boolean => Predicate.isTagged(ty, "Prim") && ty.name === "f64";

const hasFloat = (item: Item): boolean => pipe(tysOf(item), Array.some(isFloat));

const comparableIn = (items: readonly Item[]): ((item: Item) => boolean) => {
  const reached = reachedIn(items);
  return (item) => !pipe([item, ...reached(item)], Array.some(hasFloat));
};

const isMap = (ty: Ty): boolean => Predicate.isTagged(ty, "Dictionary");

const usesMap = (items: readonly Item[]): boolean =>
  pipe(items, Array.flatMap(tysOf), Array.some(isMap));

const derivePaths = (derive: readonly string[]): readonly string[] =>
  pipe(derive, Array.filter(String.includes(PATH_SEPARATOR)));

const usedExternals = ({ items, external }: Rendering): readonly string[] => {
  const tys = pipe(items, Array.flatMap(tysOf));
  const used = new Set(namesIn(tys));
  return pipe(
    Record.toEntries(external),
    Array.filter(([name]) => used.has(name)),
    Array.map(([, path]) => path),
  );
};

const importLines = (rendering: Rendering): readonly string[] => {
  const { items, derive } = rendering;
  return pipe(
    when(Array.isReadonlyArrayNonEmpty(items))(() => [
      "serde::{Deserialize, Serialize}",
      ...derivePaths(derive),
      ...when(usesMap(items))(() => ["std::collections::BTreeMap"]),
      ...usedExternals(rendering),
    ]),
    Array.sortBy(String.Order),
    Array.map((path) => `use ${path};`),
  );
};

const namesItself = (item: Item): boolean => pipe(namesIn(tysOf(item)), Array.contains(item.name));

const allowLines = (items: readonly Item[]): readonly string[] => {
  const lints = [
    ...when(pipe(items, Array.flatMap(fieldsIn), Array.some(nestsOption)))(() => [
      "clippy::option_option",
    ]),
    ...when(pipe(items, Array.some(namesItself)))(() => ["clippy::use_self"]),
  ];
  return when(Array.isReadonlyArrayNonEmpty(lints))(() => [
    `#![allow(${pipe(lints, Array.join(", "))})]`,
  ]);
};

const aliasesOf = (items: readonly Item[]): ReadonlyMap<string, Ty> =>
  new Map(
    pipe(
      items,
      Array.flatMap((item) =>
        Match.value(item).pipe(
          Match.tag("Alias", ({ name, ty }) => [[name, ty] as const]),
          Match.orElse(() => []),
        ),
      ),
    ),
  );

const aliasIn = ({ items, imported }: Rendering): AliasOf => {
  const aliases = aliasesOf([...items, ...imported]);
  return (name) => Option.fromNullishOr(aliases.get(name));
};

const keepsNullIn =
  (aliasOf: AliasOf) =>
  ({ skipNone, ty }: Field): boolean =>
    skipNone && Predicate.isTagged(ty, "Optional") && takesNull(aliasOf)(ty.of);

const spectaIn =
  ({ derive }: Rendering, aliasOf: AliasOf) =>
  (field: Field): Option.Option<Ty> => {
    const override = spectaType(aliasOf)(field.ty);
    return Option.liftPredicate(
      override,
      () =>
        pipe(derive, Array.contains(SPECTA_TYPE)) &&
        (keepsNullIn(aliasOf)(field) || rustType(override) !== rustType(field.ty)),
    );
  };

const deriveLine =
  (extra: readonly string[]) =>
  (base: readonly string[]): string =>
    `#[derive(${pipe([...base, "Serialize", "Deserialize", ...extra], Array.join(", "))})]`;

export const render = (rendering: Rendering): string => {
  const extra = pipe(rendering.derive, Array.map(shortName));
  const aliasOf = aliasIn(rendering);
  const keepsNull = keepsNullIn(aliasOf);
  const keepsAny = pipe(rendering.items, Array.flatMap(fieldsIn), Array.some(keepsNull));
  const lines = itemLines({
    derive: deriveLine(extra),
    specta: spectaIn(rendering, aliasOf),
    keepsNull,
    comparable: comparableIn([...rendering.items, ...rendering.imported]),
  });
  const sections = pipe(
    [
      [rendering.header],
      allowLines(rendering.items),
      importLines(rendering),
      pipe(rendering.constants, Array.map(constantLine)),
      ...pipe(rendering.items, Array.map(lines)),
      when(keepsAny)(() => PRESENT_LINES),
    ],
    Array.filter(Array.isReadonlyArrayNonEmpty),
    Array.map(Array.join("\n")),
  );
  return `${pipe(sections, Array.join("\n\n"))}\n`;
};

export const declaredNames = ({ items, constants }: Rendering): readonly string[] => [
  ...pipe(
    items,
    Array.map(({ name }) => name),
  ),
  ...pipe(constants, Array.map(constantName)),
];
