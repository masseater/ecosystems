import { NODE_MODULES_DIRECTORY } from "@r_masseater/glossary";
import { installedPackageJson } from "@r_masseater/node-repo/kestrion/node";
import { Array as Arr, Effect, Option, Record as Rec, Schema, String as Str, pipe } from "effect";

import type { DependencyEntry } from "#/dependency-entry.ts";
import { readManifest } from "#/package-dependencies.ts";
import { RepositoryFiles } from "#/repository-files.ts";
import { uniqueByReference } from "#/syntax.ts";

import { fingerprintOf, isInstalledPath, readStoredAs, writeStoredAs } from "./library-cache.ts";
import type { StoreScope, StoredPlace } from "./library-cache.ts";

/** @hime5 repo-kit.marked-dependencies.marks-directory */
const MARKS_DIRECTORY = "marks";

/** @hime5 repo-kit.marked-dependencies.separator */
const SEPARATOR = "\n";

/** @hime5 repo-kit.marked-dependencies.path-separator */
const PATH_SEPARATOR = "/";

/** @hime5 repo-kit.marked-dependencies.own-kind */
const OWN_KIND = "declares";

/** @hime5 repo-kit.marked-dependencies.reach-kind */
const REACH_KIND = "reaches";

/** @hime5 repo-kit.marked-dependencies.declaration-suffixes */
const DECLARATION_SUFFIXES: readonly string[] = [".d.ts", ".d.mts", ".d.cts"];

/** @hime5 repo-kit.marked-dependencies.stored-mark-json */
const StoredMarkJson = Schema.fromJsonString(
  Schema.Struct({ identity: Schema.String, marked: Schema.Boolean }),
);

/** @hime5 repo-kit.marked-dependencies.mark-scope */
export interface MarkScope extends StoreScope {
  readonly marker: string;
}

const isDeclarationFile = (file: string): boolean =>
  !pipe(Str.split(file, PATH_SEPARATOR), Arr.contains(NODE_MODULES_DIRECTORY)) &&
  pipe(
    DECLARATION_SUFFIXES,
    Arr.some((suffix) => Str.endsWith(suffix)(file)),
  );

const declaresMarker = (
  marker: string,
  directory: string,
): Effect.Effect<boolean, never, RepositoryFiles> =>
  Effect.gen(function* scanDeclarations() {
    const files = yield* RepositoryFiles;
    const walked = yield* files.walkDirectory(directory);
    const mentions = Str.includes(marker);
    return yield* Effect.findFirst(pipe(walked, Arr.filter(isDeclarationFile)), (file) =>
      files.readFile(files.join(directory, file)).pipe(Effect.map(Option.exists(mentions))),
    ).pipe(Effect.map(Option.isSome));
  });

const installedDirectoryOf =
  (directory: string) =>
  (name: string): Effect.Effect<Option.Option<string>, never, RepositoryFiles> =>
    Effect.gen(function* resolveInstalled() {
      const files = yield* RepositoryFiles;
      return yield* Option.match(installedPackageJson(name, directory), {
        onNone: () => Effect.succeedNone,
        onSome: (manifest) => files.realPath(files.dirname(manifest)).pipe(Effect.asSome),
      });
    });

const namesIn = (declared: Readonly<Record<string, string>> | undefined): readonly string[] =>
  pipe(
    Option.fromUndefinedOr(declared),
    Option.map(Rec.keys),
    Option.getOrElse(() => []),
  );

const dependedDirectoriesOf = (
  directory: string,
): Effect.Effect<readonly string[], never, RepositoryFiles> =>
  Effect.gen(function* dependedDirectories() {
    const manifest = yield* readManifest(directory);
    const names = Option.match(manifest, {
      onNone: (): readonly string[] => [],
      onSome: (found): readonly string[] => [
        ...namesIn(found.dependencies),
        ...namesIn(found.peerDependencies),
        ...namesIn(found.optionalDependencies),
      ],
    });
    const resolved = yield* Effect.forEach(names, installedDirectoryOf(directory), {
      concurrency: 1,
    });
    return Arr.getSomes(resolved);
  });

const remembered =
  (scope: MarkScope, kind: string) =>
  (
    directory: string,
    compute: Effect.Effect<boolean, never, RepositoryFiles>,
  ): Effect.Effect<boolean, never, RepositoryFiles> => {
    const key = pipe([kind, scope.marker, directory], Arr.join(SEPARATOR));
    return Option.match(scope.cache.marks.held(key), {
      onSome: Effect.succeed,
      onNone: () =>
        compute.pipe(
          Effect.tap((marked) =>
            Effect.sync(() => {
              scope.cache.marks.keep(key, marked);
            }),
          ),
        ),
    });
  };

const markedOwn =
  (scope: MarkScope) =>
  (directory: string): Effect.Effect<boolean, never, RepositoryFiles> =>
    remembered(scope, OWN_KIND)(directory, declaresMarker(scope.marker, directory));

/** @hime5 repo-kit.marked-dependencies.visits */
interface Visits {
  readonly unseen: (directories: readonly string[]) => readonly string[];
}

const visitsFrom = (start: string): Visits => {
  const seen = new Set([start]);
  return {
    unseen: (directories): readonly string[] =>
      pipe(
        directories,
        Arr.filter((directory) => {
          const fresh = !seen.has(directory);
          seen.add(directory);
          return fresh;
        }),
      ),
  };
};

const reachesFrom =
  (scope: MarkScope, visits: Visits) =>
  (pending: readonly string[]): Effect.Effect<boolean, never, RepositoryFiles> =>
    Arr.matchLeft(pending, {
      onEmpty: () => Effect.succeed(false),
      onNonEmpty: (directory, rest) =>
        markedOwn(scope)(directory).pipe(
          Effect.flatMap((marked) => {
            if (marked) {
              return Effect.succeed(true);
            }
            return dependedDirectoriesOf(directory).pipe(
              Effect.flatMap((depended) =>
                reachesFrom(scope, visits)([...rest, ...visits.unseen(depended)]),
              ),
            );
          }),
        ),
    });

const markPlace = (scope: MarkScope): StoredPlace => ({ scope, directory: MARKS_DIRECTORY });

const persistedIdentityOf = (
  scope: MarkScope,
  directory: string,
): Effect.Effect<Option.Option<string>, never, RepositoryFiles> =>
  fingerprintOf(scope).pipe(
    Effect.map((fingerprint) =>
      pipe(
        fingerprint,
        Option.filter(() => isInstalledPath(directory)),
        Option.map((held) => pipe([held, scope.marker, directory], Arr.join(SEPARATOR))),
      ),
    ),
  );

const reachedMarker = (
  scope: MarkScope,
  directory: string,
): Effect.Effect<boolean, never, RepositoryFiles> =>
  Effect.suspend(() => reachesFrom(scope, visitsFrom(directory))([directory]));

const storedMark = (
  scope: MarkScope,
  directory: string,
): Effect.Effect<boolean, never, RepositoryFiles> =>
  Effect.gen(function* markDirectory() {
    const persisted = yield* persistedIdentityOf(scope, directory);
    if (Option.isNone(persisted)) {
      return yield* reachedMarker(scope, directory);
    }
    const stored = yield* readStoredAs(markPlace(scope), StoredMarkJson)(persisted.value);
    if (Option.isSome(stored)) {
      return stored.value.marked;
    }
    const marked = yield* reachedMarker(scope, directory);
    yield* writeStoredAs(markPlace(scope), StoredMarkJson)({ identity: persisted.value, marked });
    return marked;
  });

const markedDirectory =
  (scope: MarkScope) =>
  (directory: string): Effect.Effect<boolean, never, RepositoryFiles> =>
    remembered(scope, REACH_KIND)(directory, storedMark(scope, directory));

export const markedEntries = (
  scope: MarkScope,
  entries: readonly DependencyEntry[],
): Effect.Effect<readonly DependencyEntry[], never, RepositoryFiles> =>
  Effect.gen(function* markEntries() {
    const directories = uniqueByReference(
      pipe(
        entries,
        Arr.map((entry) => entry.installedDirectory),
        Arr.filter(isInstalledPath),
      ),
    );
    const marks = yield* Effect.forEach(directories, markedDirectory(scope), { concurrency: 1 });
    const unmarked = new Set(
      pipe(
        Arr.zip(directories, marks),
        Arr.filter(([, isMarked]) => !isMarked),
        Arr.map(([directory]) => directory),
      ),
    );
    return pipe(
      entries,
      Arr.filter((entry) => !unmarked.has(entry.installedDirectory)),
    );
  });
