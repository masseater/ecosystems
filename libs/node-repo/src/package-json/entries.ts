import {
  Array as Arr,
  Function as Fn,
  Predicate,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";

import type { PackageJson } from "./package-json.ts";

/**
 * Argument count that marks a call of a dual function as data first.
 * @hime5 node-repo.entries.data-first-arity
 */
const DATA_FIRST_ARITY = 2;

/**
 * Recognizes the scope of a package name.
 * @hime5 node-repo.entries.scope
 */
const SCOPE = /^@[^/]+\//u;

/**
 * Export subpath of a package's main entry.
 * @hime5 node-repo.entries.root-subpath
 */
export const ROOT_SUBPATH = ".";

/**
 * Prefix of every export subpath other than the main entry.
 * @hime5 node-repo.entries.subpath-prefix
 */
export const SUBPATH_PREFIX = "./";

/** Drops the scope from a package name. */
export const unscopedNameOf = (name: string): string => Str.replace(SCOPE, "")(name);

/** Builds the specifier code imports an export subpath with. */
export const importSpecifierOf: {
  (subpath: string): (importName: string) => string;
  (importName: string, subpath: string): string;
} = Fn.dual(DATA_FIRST_ARITY, (importName: string, subpath: string): string => {
  if (subpath === ROOT_SUBPATH) {
    return importName;
  }
  return `${importName}/${Str.slice(SUBPATH_PREFIX.length)(subpath)}`;
});

/**
 * Lists the export subpaths of a package with their targets, whichever form the field is written
 * in.
 */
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

/** Lists every path an export target names under any condition. */
export const targetsIn = (held: unknown): readonly string[] => {
  if (Predicate.isString(held)) {
    return [held];
  }
  if (!Predicate.isObject(held)) {
    return [];
  }
  return pipe(Rec.values(held), Arr.flatMap(targetsIn));
};

/** Lists the commands a package installs with their paths. */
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
