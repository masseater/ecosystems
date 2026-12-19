import { Array, Match, Option, Predicate, Record, String, pipe } from "effect";

import { itemLines } from "#/render-rust/render-items.ts";
import { someTy, spectaType } from "#/render-rust/rust-type.ts";
import { screamingSnakeCase } from "#/rust-item/index.ts";
import type { Constant, Item, Ty } from "#/rust-item/index.ts";
import { escape, when } from "#/rust-text.ts";

/** @hime5 node-repo.render.rendering */
export interface Rendering {
  readonly header: string;
  readonly derive: readonly string[];
  readonly items: readonly Item[];
  readonly imported: readonly Item[];
  readonly external: Readonly<Record<string, string>>;
  readonly constants: readonly Constant[];
}

/** @hime5 node-repo.render.specta-type */
const SPECTA_TYPE = "specta::Type";

/** @hime5 node-repo.render.path-separator */
const PATH_SEPARATOR = "::";

const tysOf = (item: Item): readonly Ty[] =>
  Match.value(item).pipe(
    Match.tagsExhaustive({
      Struct: ({ fields }) =>
        pipe(
          fields,
          Array.map(({ ty }) => ty),
        ),
      Tagged: ({ variants }) =>
        pipe(
          variants,
          Array.flatMap(({ fields }) => fields),
          Array.map(({ ty }) => ty),
        ),
      Enumeration: () => [],
      Alias: ({ ty }) => [ty],
    }),
  );

const directFloat =
  (isFloat: (name: string) => boolean) =>
  (ty: Ty): boolean =>
    Match.value(ty).pipe(
      Match.tag("Prim", ({ name }) => name === "f64"),
      Match.tag("Named", ({ name }) => isFloat(name)),
      Match.orElse(() => false),
    );

const itemHasFloat = (isFloat: (name: string) => boolean): ((item: Item) => boolean) => {
  const floatTy = someTy(directFloat(isFloat));
  return (item) => pipe(tysOf(item), Array.some(floatTy));
};

const floatsIn = (items: readonly Item[]): ((name: string) => boolean) => {
  const byName = new Map(
    pipe(
      items,
      Array.map((item) => [item.name, item] as const),
    ),
  );
  const memo = new Map<string, boolean>();
  const isFloat = (name: string): boolean =>
    pipe(
      Option.fromNullishOr(memo.get(name)),
      Option.getOrElse(() => {
        memo.set(name, false);
        const result = pipe(
          Option.fromNullishOr(byName.get(name)),
          Option.exists(itemHasFloat(isFloat)),
        );
        memo.set(name, result);
        return result;
      }),
    );
  return isFloat;
};

const constantName = ({ name }: Constant): string => screamingSnakeCase(name);

const constantLine = (constant: Constant): string => {
  const rustName = constantName(constant);
  const { value } = constant;
  return Match.value(value).pipe(
    Match.when(Predicate.isString, (text) => `pub const ${rustName}: &str = "${escape(text)}";`),
    Match.when(
      Predicate.isBoolean,
      (flag) => `pub const ${rustName}: bool = ${globalThis.String(flag)};`,
    ),
    Match.when(
      Number.isInteger,
      (count) => `pub const ${rustName}: i64 = ${globalThis.String(count)};`,
    ),
    Match.orElse((amount) => `pub const ${rustName}: f64 = ${globalThis.String(amount)};`),
  );
};

const isMap = (ty: Ty): boolean => Predicate.isTagged(ty, "Dictionary");

const usesMap = (items: readonly Item[]): boolean =>
  pipe(items, Array.flatMap(tysOf), Array.some(someTy(isMap)));

const derivePaths = (derive: readonly string[]): readonly string[] =>
  pipe(derive, Array.filter(String.includes(PATH_SEPARATOR)));

const namesType =
  (name: string) =>
  (ty: Ty): boolean =>
    Predicate.isTagged(ty, "Named") && ty.name === name;

const usedBy =
  (tys: readonly Ty[]) =>
  ([name]: readonly [string, string]): boolean => {
    const named = someTy(namesType(name));
    return pipe(tys, Array.some(named));
  };

const usedExternals = ({ items, external }: Rendering): readonly string[] => {
  const used = usedBy(pipe(items, Array.flatMap(tysOf)));
  return pipe(
    Record.toEntries(external),
    Array.filter(used),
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

const spectaOf = ({ derive, items, imported }: Rendering): ((ty: Ty) => Ty) => {
  const aliases = aliasesOf([...items, ...imported]);
  return Match.value(pipe(derive, Array.contains(SPECTA_TYPE))).pipe(
    Match.when(true, () => spectaType((name) => Option.fromNullishOr(aliases.get(name)))),
    Match.orElse(() => (ty: Ty) => ty),
  );
};

const shortName = (path: string): string =>
  pipe(path, String.split(PATH_SEPARATOR), Array.lastNonEmpty);

const deriveLine =
  (extra: readonly string[]) =>
  (base: readonly string[]): string =>
    `#[derive(${pipe([...base, "Serialize", "Deserialize", ...extra], Array.join(", "))})]`;

export const render = (rendering: Rendering): string => {
  const extra = pipe(rendering.derive, Array.map(shortName));
  const lines = itemLines({
    derive: deriveLine(extra),
    specta: spectaOf(rendering),
    hasFloat: floatsIn([...rendering.items, ...rendering.imported]),
  });
  const sections = pipe(
    [
      [rendering.header],
      importLines(rendering),
      pipe(rendering.constants, Array.map(constantLine)),
      ...pipe(rendering.items, Array.map(lines)),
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
