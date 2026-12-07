import { Array, Match, Option, Predicate, Record, String, pipe } from "effect";

import { itemLines } from "#/render-rust/render-items.ts";
import { someTy, spectaType } from "#/render-rust/rust-type.ts";
import { screamingSnakeCase } from "#/rust-item/index.ts";
import type { Constant, Item, Ty } from "#/rust-item/index.ts";
import { escape, when } from "#/rust-text.ts";

/**
 * Everything needed to write one generated Rust module: its header, extra derives, local and
 * imported items, external type paths and constants.
 */
export interface Rendering {
  readonly header: string;
  readonly derive: readonly string[];
  readonly items: readonly Item[];
  readonly imported: readonly Item[];
  readonly external: Readonly<Record<string, string>>;
  readonly constants: readonly Constant[];
}

/**
 * Derive path that switches type output to the specta-compatible form when a module asks for it.
 * @hime5 node-repo.render.specta-type
 */
const SPECTA_TYPE = "specta::Type";

/**
 * Rust module path separator, used to tell full derive paths from bare names and to take a path's
 * last segment.
 * @hime5 node-repo.render.path-separator
 */
const PATH_SEPARATOR = "::";

/**
 * Collects the field and alias types directly held by an item, so whole-module scans can inspect
 * them.
 */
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

/** Tells whether a type is a floating-point number itself or names an item that contains one. */
const directFloat =
  (isFloat: (name: string) => boolean) =>
  (ty: Ty): boolean =>
    Match.value(ty).pipe(
      Match.tag("Prim", ({ name }) => name === "f64"),
      Match.tag("Named", ({ name }) => isFloat(name)),
      Match.orElse(() => false),
    );

/** Tells whether any type inside an item reaches a float, which rules out deriving Eq for it. */
const itemHasFloat = (isFloat: (name: string) => boolean): ((item: Item) => boolean) => {
  const floatTy = someTy(directFloat(isFloat));
  return (item) => pipe(tysOf(item), Array.some(floatTy));
};

/**
 * Builds a memoized lookup that says which named items transitively contain a float, guarding
 * against recursive references.
 */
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

/** Writes a schema constant as a Rust pub const of the matching primitive type. */
const constantLine = ({ name, value }: Constant): string => {
  const rustName = screamingSnakeCase(name);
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

/** Recognizes a dictionary type, which needs the BTreeMap import. */
const isMap = (ty: Ty): boolean => Predicate.isTagged(ty, "Dictionary");

/**
 * Tells whether any item in the module holds a dictionary, so the BTreeMap import is added only
 * when needed.
 */
const usesMap = (items: readonly Item[]): boolean =>
  pipe(items, Array.flatMap(tysOf), Array.some(someTy(isMap)));

/** Keeps the derives given as full Rust paths, which must be imported with a use line. */
const derivePaths = (derive: readonly string[]): readonly string[] =>
  pipe(derive, Array.filter(String.includes(PATH_SEPARATOR)));

/** Matches a type that refers to a given item by name. */
const namesType =
  (name: string) =>
  (ty: Ty): boolean =>
    Predicate.isTagged(ty, "Named") && ty.name === name;

/** Tells whether an external type entry is referenced by any of the given types. */
const usedBy =
  (tys: readonly Ty[]) =>
  ([name]: readonly [string, string]): boolean => {
    const named = someTy(namesType(name));
    return pipe(tys, Array.some(named));
  };

/** Lists the import paths of external types that the module's items actually reference. */
const usedExternals = ({ items, external }: Rendering): readonly string[] => {
  const used = usedBy(pipe(items, Array.flatMap(tysOf)));
  return pipe(
    Record.toEntries(external),
    Array.filter(used),
    Array.map(([, path]) => path),
  );
};

/**
 * Writes the sorted use lines a module needs: serde, path derives, BTreeMap and referenced external
 * types.
 */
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

/**
 * Maps each alias item's name to the type it stands for, so specta output can see through aliases.
 */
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

/**
 * Picks the type transform for the module: the specta-compatible rewrite when the specta derive is
 * requested, otherwise the identity.
 */
const spectaOf = ({ derive, items, imported }: Rendering): ((ty: Ty) => Ty) => {
  const aliases = aliasesOf([...items, ...imported]);
  return Match.value(pipe(derive, Array.contains(SPECTA_TYPE))).pipe(
    Match.when(true, () => spectaType((name) => Option.fromNullishOr(aliases.get(name)))),
    Match.orElse(() => (ty: Ty) => ty),
  );
};

/** Takes the last segment of a Rust path, the bare name written inside a derive attribute. */
const shortName = (path: string): string =>
  pipe(path, String.split(PATH_SEPARATOR), Array.lastNonEmpty);

/**
 * Writes the derive attribute from an item's base traits plus serde and the module's extra derives.
 */
const deriveLine =
  (extra: readonly string[]) =>
  (base: readonly string[]): string =>
    `#[derive(${pipe([...base, "Serialize", "Deserialize", ...extra], Array.join(", "))})]`;

/**
 * Writes the complete Rust source of a generated module from its header, imports, constants and
 * items.
 */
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
