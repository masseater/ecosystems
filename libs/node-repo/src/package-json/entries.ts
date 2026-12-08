import {
  Array as Arr,
  Function as Fn,
  Predicate,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";

import type { PackageJson } from "./package-json.ts";

/** @hime5 node-repo.entries.data-first-arity Argument count that marks a call of a dual function as data first. */
const DATA_FIRST_ARITY = 2;

/** @hime5 node-repo.entries.scope Recognizes the scope of a package name. */
const SCOPE = /^@[^/]+\//u;

/** @hime5 node-repo.entries.root-subpath Export subpath of a package's main entry. */
export const ROOT_SUBPATH = ".";

/** @hime5 node-repo.entries.subpath-prefix Prefix of every export subpath other than the main entry. */
export const SUBPATH_PREFIX = "./";

export const unscopedNameOf = (name: string): string => Str.replace(SCOPE, "")(name);

export const importSpecifierOf: {
  (subpath: string): (importName: string) => string;
  (importName: string, subpath: string): string;
} = Fn.dual(DATA_FIRST_ARITY, (importName: string, subpath: string): string => {
  if (subpath === ROOT_SUBPATH) {
    return importName;
  }
  return `${importName}/${Str.slice(SUBPATH_PREFIX.length)(subpath)}`;
});

export const exportEntriesOf = (exportsField: unknown): readonly (readonly [string, unknown])[] => {
  if (!Predicate.isObject(exportsField)) {
    return [[ROOT_SUBPATH, exportsField]];
  }
  const entries = Rec.toEntries(exportsField);
  if (
    pipe(
      entries,
      Arr.every(([subpath]) => Str.startsWith(ROOT_SUBPATH)(subpath)),
    )
  ) {
    return entries;
  }
  return [[ROOT_SUBPATH, exportsField]];
};

export const targetsIn = (held: unknown): readonly string[] => {
  if (Predicate.isString(held)) {
    return [held];
  }
  if (!Predicate.isObject(held)) {
    return [];
  }
  return pipe(Rec.values(held), Arr.flatMap(targetsIn));
};

export const binEntriesOf = ({
  name,
  bin,
}: Pick<PackageJson, "name" | "bin">): readonly (readonly [string, string])[] => {
  if (Predicate.isString(bin)) {
    return pipe(
      Arr.fromNullishOr(name),
      Arr.map((own): readonly [string, string] => [unscopedNameOf(own), bin]),
    );
  }
  return Rec.toEntries(bin ?? {});
};
