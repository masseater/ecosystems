import { withoutPrefix, withoutSuffix } from "@r_masseater/quinvaro";
import {
  Array as Arr,
  Function as Fn,
  Option,
  Predicate,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";

import type { PackageJson } from "./package-json.ts";

/** @hime5 node-repo.entries.data-first-arity */
const DATA_FIRST_ARITY = 2;

/** @hime5 node-repo.entries.scope-prefix */
const SCOPE_PREFIX = "@";

/** @hime5 node-repo.entries.scope-separator */
const SCOPE_SEPARATOR = "/";

/** @hime5 node-repo.entries.git-prefix */
const GIT_PREFIX = "git+";

/** @hime5 node-repo.entries.git-suffix */
const GIT_SUFFIX = ".git";

/** @hime5 node-repo.entries.root-subpath */
const ROOT_SUBPATH = ".";

/** @hime5 node-repo.entries.subpath-prefix */
const SUBPATH_PREFIX = "./";

export const isSubpath = (key: string): boolean =>
  key === ROOT_SUBPATH || Str.startsWith(SUBPATH_PREFIX)(key);

export const unscopedNameOf = (name: string): string => {
  if (!Str.startsWith(SCOPE_PREFIX)(name)) {
    return name;
  }
  return Option.match(Str.indexOf(SCOPE_SEPARATOR)(name), {
    onNone: () => name,
    onSome: (slash) => {
      if (slash > SCOPE_PREFIX.length) {
        return Str.slice(slash + SCOPE_SEPARATOR.length)(name);
      }
      return name;
    },
  });
};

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

export const repositoryUrl = (url: string): string =>
  pipe(url, withoutPrefix(GIT_PREFIX), withoutSuffix(GIT_SUFFIX));
