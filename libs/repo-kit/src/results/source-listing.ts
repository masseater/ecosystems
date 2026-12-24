import { JSON_EXTENSION } from "@r_masseater/glossary";
import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";

import { RepositoryFiles } from "#/repository-files.ts";
import { DECLARATIONS_SUFFIXES, SCRIPT_SUFFIXES } from "#/script-suffixes.ts";

/** @hime5 repo-kit.source-listing.jsx-extension */
const JSX_EXTENSION = ".jsx";

/** @hime5 repo-kit.source-listing.source-extensions */
const SOURCE_EXTENSIONS: readonly string[] = [
  ...DECLARATIONS_SUFFIXES,
  ...pipe(
    SCRIPT_SUFFIXES,
    Arr.map(([script]) => script),
  ),
  JSX_EXTENSION,
  JSON_EXTENSION,
];

/** @hime5 repo-kit.source-listing.skipped-directories */
const SKIPPED_DIRECTORIES: ReadonlySet<string> = new Set([
  "node_modules",
  "bower_components",
  "jspm_packages",
]);

/** @hime5 repo-kit.source-listing.hidden-prefix */
const HIDDEN_PREFIX = ".";

/** @hime5 repo-kit.source-listing.directory-mark */
const DIRECTORY_MARK = "/";

/** @hime5 repo-kit.source-listing.answer-separator */
const ANSWER_SEPARATOR = "\n";

/** @hime5 repo-kit.source-listing.stat-concurrency */
const STAT_CONCURRENCY = 16;

/** @hime5 repo-kit.source-listing.entry */
interface Entry {
  readonly name: string;
  readonly directory: boolean;
}

const isSource = (name: string): boolean =>
  pipe(
    SOURCE_EXTENSIONS,
    Arr.some((extension) => Str.endsWith(extension)(name)),
  );

const entryOf =
  (directory: string) =>
  (name: string): Effect.Effect<Entry, never, RepositoryFiles> =>
    Effect.gen(function* entry() {
      if (isSource(name)) {
        return { name, directory: false };
      }
      const files = yield* RepositoryFiles;
      const found = yield* files.isDirectory(files.join(directory, name));
      return { name, directory: Option.getOrElse(found, () => false) };
    });

const entriesOf = (directory: string): Effect.Effect<readonly Entry[], never, RepositoryFiles> =>
  Effect.gen(function* entries() {
    const files = yield* RepositoryFiles;
    const names = yield* files.readDirectory(directory);
    return yield* Effect.forEach(names, entryOf(directory), { concurrency: STAT_CONCURRENCY });
  });

const answerOf = (names: readonly string[]): string =>
  pipe(Arr.sort(names, Str.Order), Arr.join(ANSWER_SEPARATOR));

const shownName = ({ name, directory }: Entry): string => {
  if (directory) {
    return `${name}${DIRECTORY_MARK}`;
  }
  return name;
};

export const entriesAnswer = (directory: string): Effect.Effect<string, never, RepositoryFiles> =>
  entriesOf(directory).pipe(
    Effect.map((entries) =>
      answerOf(
        pipe(
          entries,
          Arr.filter((entry) => entry.directory || isSource(entry.name)),
          Arr.map(shownName),
        ),
      ),
    ),
  );

const isWalked = ({ name, directory }: Entry): boolean =>
  directory && !SKIPPED_DIRECTORIES.has(name) && !Str.startsWith(HIDDEN_PREFIX)(name);

/** @hime5 repo-kit.source-listing.walked-sources */
export interface WalkedSources {
  readonly answer: string;
  readonly directories: readonly string[];
}

export const walkedSources = (
  directory: string,
): Effect.Effect<WalkedSources, never, RepositoryFiles> => {
  const seen = new Set<string>();
  const walked = (
    current: string,
    prefix: string,
  ): Effect.Effect<readonly string[], never, RepositoryFiles> =>
    Effect.gen(function* walk() {
      const files = yield* RepositoryFiles;
      const real = yield* files.realPath(current);
      if (seen.has(real)) {
        return [];
      }
      seen.add(real);
      const entries = yield* entriesOf(current);
      const own = pipe(
        entries,
        Arr.filter((entry) => !entry.directory && isSource(entry.name)),
        Arr.map(({ name }) => `${prefix}${name}`),
      );
      const nested = yield* Effect.forEach(
        pipe(entries, Arr.filter(isWalked)),
        ({ name }) => walked(files.join(current, name), `${prefix}${name}${DIRECTORY_MARK}`),
        { concurrency: 1 },
      );
      return [...own, ...Arr.flatten(nested)];
    });
  return walked(directory, "").pipe(
    Effect.map((names) => ({ answer: answerOf(names), directories: [...seen] })),
  );
};

export const sourcesAnswer = (directory: string): Effect.Effect<string, never, RepositoryFiles> =>
  walkedSources(directory).pipe(Effect.map(({ answer }) => answer));
