import { withoutPrefix, withoutSuffix } from "@r_masseater/quinvaro";
import { Array as Arr, Option, Predicate, Record as Rec, String as Str, pipe } from "effect";

import type { PackageJson } from "./package-json.ts";

/** @hime5 pnpm-files.names.scope-prefix */
const SCOPE_PREFIX = "@";

/** @hime5 pnpm-files.names.scope-separator */
const SCOPE_SEPARATOR = "/";

/** @hime5 pnpm-files.names.git-prefix */
const GIT_PREFIX = "git+";

/** @hime5 pnpm-files.names.git-suffix */
const GIT_SUFFIX = ".git";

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
