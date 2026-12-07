import { Array as Arr, Effect, String as Str, pipe } from "effect";

import type { Reachability } from "#/presets/audit-workflows/github.ts";

/**
 * Path under the project of the cache that remembers commits already found reachable from their
 * repository.
 * @hime5 fu4.reachability.cache-file
 */
export const REACHABLE_FILE = [
  "node_modules",
  ".cache",
  "fu4",
  "zizmor-reachable-commits.txt",
] as const;

/** Cache line for a commit of a repository, lowercased so case does not matter. */
const keyOf = (slug: string, commit: string): string =>
  `${Str.toLowerCase(slug)} ${Str.toLowerCase(commit)}`;

/** Non-empty lines of the saved cache. */
const linesOf = (text: string): Set<string> =>
  new Set(
    pipe(
      Str.split("\n")(text),
      Arr.filter((line) => Str.isNonEmpty(line)),
    ),
  );

/** Remembers reachable commits in memory and appends newly found ones to the cache file. */
export const reachabilityOf =
  (append: (line: string) => Effect.Effect<void>) =>
  (saved: string): Reachability => {
    const keys = linesOf(saved);
    return {
      known: (slug) => (commit) => Effect.succeed(keys.has(keyOf(slug, commit))),
      remember: (slug) => (commit) => {
        const key = keyOf(slug, commit);
        if (keys.has(key)) {
          return Effect.void;
        }
        keys.add(key);
        return append(`${key}\n`);
      },
    };
  };
