import {
  Array as Arr,
  Effect,
  Option,
  Order,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";
import type { Scope } from "effect";

import { SyntaxKind } from "#/compiler.ts";
import type { Checker, ParsedCommandLine } from "#/compiler.ts";
import type { DependencyEntry } from "#/package-dependencies.ts";
import { RepositoryFiles, cacheDirectoryOf } from "#/repository-files.ts";

import { implementationFingerprint } from "./implementation.ts";
import { indexOfEntry, mergeIndexes } from "./library.ts";
import type { LibraryIndex } from "./library.ts";

/** @hime5 repo-kit.library-cache.tool-name */
const TOOL_NAME = "repo-kit";

/** @hime5 repo-kit.library-cache.directory */
const LIBRARY_DIRECTORY = "library";

/** @hime5 repo-kit.library-cache.suffix */
const SUFFIX = ".json";

/** @hime5 repo-kit.library-cache.lockfile */
const LOCKFILE = "pnpm-lock.yaml";

/** @hime5 repo-kit.library-cache.installed-segment */
const INSTALLED_SEGMENT = "/node_modules/";

/** @hime5 repo-kit.library-cache.separator */
const SEPARATOR = "\n";

/** @hime5 repo-kit.library-cache.path-options */
const PATH_OPTIONS: ReadonlySet<string> = new Set([
  "configFilePath",
  "pathsBasePath",
  "rootDir",
  "rootDirs",
  "outDir",
  "outFile",
  "declarationDir",
  "tsBuildInfoFile",
  "project",
  "plugins",
]);

/** @hime5 repo-kit.library-cache.value-schema */
const ValueSchema = Schema.Union([Schema.String, Schema.Finite]);

/** @hime5 repo-kit.library-cache.vocabulary-schema */
const VocabularySchema = Schema.Struct({
  specifier: Schema.String,
  typeName: Schema.String,
  vocabulary: Schema.Struct({
    values: Schema.Array(ValueSchema),
    admitsUnnamedValues: Schema.Boolean,
  }),
});

/** @hime5 repo-kit.library-cache.declaration-schema */
const DeclarationSchema = Schema.Struct({
  file: Schema.String,
  pos: Schema.Int,
  kind: Schema.Enum(SyntaxKind),
});

/** @hime5 repo-kit.library-cache.shape-schema */
const ShapeSchema = Schema.Struct({
  specifier: Schema.String,
  typeName: Schema.String,
  form: Schema.Literals(["declared", "schema"]),
  declaration: DeclarationSchema,
  propertyNames: Schema.Array(Schema.String),
});

/** @hime5 repo-kit.library-cache.index-schema */
const IndexSchema = Schema.Struct({
  vocabularies: Schema.Array(VocabularySchema),
  shapes: Schema.Array(ShapeSchema),
  typeNames: Schema.Array(Schema.String),
  tagNames: Schema.Array(Schema.String),
});

/** @hime5 repo-kit.library-cache.stored-json */
const StoredJson = Schema.fromJsonString(
  Schema.Struct({ identity: Schema.String, index: IndexSchema }),
);

/** @hime5 repo-kit.library-cache.options-json */
const OptionsJson = Schema.fromJsonString(Schema.Unknown);

/** @hime5 repo-kit.library-cache.options-record */
const OptionsRecord = Schema.Record(Schema.String, Schema.Unknown);

export interface Memory<Value> {
  readonly held: (key: string) => Option.Option<Value>;
  readonly keep: (key: string, value: Value) => void;
}

/** @hime5 repo-kit.library-cache.library-cache */
export interface LibraryCache {
  readonly indexes: Memory<LibraryIndex>;
  readonly fingerprints: Memory<Option.Option<string>>;
  readonly marks: Memory<boolean>;
}

const memoryOf = <Value>(): Memory<Value> => {
  const values = new Map<string, Value>();
  return {
    held: (key) => Option.fromUndefinedOr(values.get(key)),
    keep: (key, value): void => {
      values.set(key, value);
    },
  };
};

export const libraryCache = (): LibraryCache => ({
  indexes: memoryOf<LibraryIndex>(),
  fingerprints: memoryOf<Option.Option<string>>(),
  marks: memoryOf<boolean>(),
});

/** @hime5 repo-kit.library-cache.store-scope */
export interface StoreScope {
  readonly cache: LibraryCache;
  readonly root: string;
}

/** @hime5 repo-kit.library-cache.library-scope */
export interface LibraryScope extends StoreScope {
  readonly options: string;
}

/** @hime5 repo-kit.library-cache.stored-place */
export interface StoredPlace {
  readonly scope: StoreScope;
  readonly directory: string;
}

/** @hime5 repo-kit.library-cache.identified */
export interface Identified {
  readonly identity: string;
}

const entryName = ([name]: readonly [string, unknown]): string => name;

const entriesOf = (options: unknown): readonly (readonly [string, unknown])[] =>
  pipe(
    Schema.decodeUnknownOption(OptionsRecord)(options),
    Option.map(Rec.toEntries),
    Option.getOrElse((): readonly (readonly [string, unknown])[] => []),
  );

export const optionsKeyOf = (
  options: ParsedCommandLine["options"],
): Effect.Effect<string, never, RepositoryFiles> =>
  Effect.gen(function* hashOptions() {
    const files = yield* RepositoryFiles;
    const stable = pipe(
      entriesOf(options),
      Arr.filter(([name]) => !PATH_OPTIONS.has(name)),
      Arr.sortBy(Order.mapInput(Order.String, entryName)),
    );
    const text = yield* Schema.encodeEffect(OptionsJson)(stable).pipe(Effect.orDie);
    return yield* files.hash(text);
  });

const hashedFingerprint = (
  lockfile: string,
): Effect.Effect<Option.Option<string>, never, RepositoryFiles> =>
  Effect.gen(function* hashLockfile() {
    const files = yield* RepositoryFiles;
    const implementation = yield* implementationFingerprint(import.meta.filename);
    const lock = yield* files.hash(lockfile);
    return Option.some(`${implementation}${SEPARATOR}${lock}`);
  });

const readFingerprint = (
  root: string,
): Effect.Effect<Option.Option<string>, never, RepositoryFiles> =>
  Effect.gen(function* readLockfile() {
    const files = yield* RepositoryFiles;
    const lockfile = yield* files.readFile(files.join(root, LOCKFILE));
    return yield* Option.match(lockfile, {
      onNone: () => Effect.succeed(Option.none<string>()),
      onSome: hashedFingerprint,
    });
  });

export const fingerprintOf = (
  scope: StoreScope,
): Effect.Effect<Option.Option<string>, never, RepositoryFiles> =>
  Option.match(scope.cache.fingerprints.held(scope.root), {
    onSome: (held) => Effect.succeed(held),
    onNone: () =>
      readFingerprint(scope.root).pipe(
        Effect.tap((fingerprint) =>
          Effect.sync(() => {
            scope.cache.fingerprints.keep(scope.root, fingerprint);
          }),
        ),
      ),
  });

export const isInstalledPath = (path: string): boolean => Str.includes(INSTALLED_SEGMENT)(path);

const memoryKeyOf = (scope: LibraryScope, entry: DependencyEntry): string =>
  pipe([scope.root, scope.options, entry.declarationsPath], Arr.join(SEPARATOR));

const identityOf = (scope: LibraryScope, fingerprint: string, entry: DependencyEntry): string =>
  pipe([fingerprint, scope.root, scope.options, entry.declarationsPath], Arr.join(SEPARATOR));

const persistedIdentityOf = (
  scope: LibraryScope,
  entry: DependencyEntry,
): Effect.Effect<Option.Option<string>, never, RepositoryFiles> =>
  fingerprintOf(scope).pipe(
    Effect.map((fingerprint) =>
      pipe(
        fingerprint,
        Option.filter(() => isInstalledPath(entry.declarationsPath)),
        Option.map((held) => identityOf(scope, held, entry)),
      ),
    ),
  );

const storedFile = (
  place: StoredPlace,
  identity: string,
): Effect.Effect<string, never, RepositoryFiles> =>
  Effect.gen(function* locateStored() {
    const files = yield* RepositoryFiles;
    const name = yield* files.hash(identity);
    return files.join(
      place.scope.root,
      ...cacheDirectoryOf(TOOL_NAME),
      place.directory,
      `${name}${SUFFIX}`,
    );
  });

export const readStoredAs =
  <Stored extends Identified>(place: StoredPlace, codec: Schema.Codec<Stored, string>) =>
  (identity: string): Effect.Effect<Option.Option<Stored>, never, RepositoryFiles> =>
    Effect.gen(function* readIndex() {
      const files = yield* RepositoryFiles;
      const text = yield* storedFile(place, identity).pipe(Effect.flatMap(files.readFile));
      return pipe(
        text,
        Option.flatMap(Schema.decodeUnknownOption(codec)),
        Option.filter((stored) => stored.identity === identity),
      );
    });

export const writeStoredAs =
  <Stored extends Identified>(place: StoredPlace, codec: Schema.Codec<Stored, string>) =>
  (stored: Stored): Effect.Effect<void, never, RepositoryFiles> =>
    Effect.gen(function* writeIndex() {
      const files = yield* RepositoryFiles;
      const file = yield* storedFile(place, stored.identity);
      const text = yield* Schema.encodeEffect(codec)(stored).pipe(Effect.orDie);
      yield* files.writeFile(file, text);
    });

const libraryPlace = (scope: LibraryScope): StoredPlace => ({
  scope,
  directory: LIBRARY_DIRECTORY,
});

const storedIndexOf = (
  scope: LibraryScope,
  identity: Option.Option<string>,
): Effect.Effect<Option.Option<LibraryIndex>, never, RepositoryFiles> =>
  Option.match(identity, {
    onNone: () => Effect.succeedNone,
    onSome: (found) =>
      readStoredAs(
        libraryPlace(scope),
        StoredJson,
      )(found).pipe(Effect.map(Option.map((stored) => stored.index))),
  });

const heldIndex = (
  scope: LibraryScope,
  entry: DependencyEntry,
): Effect.Effect<Option.Option<LibraryIndex>, never, RepositoryFiles> =>
  Option.match(scope.cache.indexes.held(memoryKeyOf(scope, entry)), {
    onSome: (held) => Effect.succeedSome(held),
    onNone: () =>
      persistedIdentityOf(scope, entry).pipe(
        Effect.flatMap((identity) => storedIndexOf(scope, identity)),
        Effect.tap(
          Option.match({
            onNone: () => Effect.void,
            onSome: (index) =>
              Effect.sync(() => {
                scope.cache.indexes.keep(memoryKeyOf(scope, entry), index);
              }),
          }),
        ),
      ),
  });

const computedIndex =
  (scope: LibraryScope, checker: Checker) =>
  (entry: DependencyEntry): Effect.Effect<LibraryIndex, never, RepositoryFiles> =>
    Effect.gen(function* computeIndex() {
      const index = indexOfEntry(checker)(entry);
      scope.cache.indexes.keep(memoryKeyOf(scope, entry), index);
      const persisted = yield* persistedIdentityOf(scope, entry);
      yield* Option.match(persisted, {
        onNone: () => Effect.void,
        onSome: (identity) => writeStoredAs(libraryPlace(scope), StoredJson)({ identity, index }),
      });
      return index;
    });

const computedIndexes = (
  scope: LibraryScope,
  missing: readonly DependencyEntry[],
  checkerOf: Effect.Effect<Checker, never, Scope.Scope>,
): Effect.Effect<ReadonlyMap<string, LibraryIndex>, never, RepositoryFiles> => {
  if (!Arr.isReadonlyArrayNonEmpty(missing)) {
    return Effect.succeed(new Map());
  }
  const paths = pipe(
    missing,
    Arr.map((entry) => entry.declarationsPath),
  );
  return checkerOf.pipe(
    Effect.flatMap((checker) =>
      Effect.forEach(missing, computedIndex(scope, checker), { concurrency: 1 }),
    ),
    Effect.map((indexes) => new Map(Arr.zip(paths, indexes))),
    Effect.scoped,
  );
};

export const libraryIndexOf = (
  scope: LibraryScope,
  entries: readonly DependencyEntry[],
  checkerOf: Effect.Effect<Checker, never, Scope.Scope>,
): Effect.Effect<LibraryIndex, never, RepositoryFiles> =>
  Effect.gen(function* indexLibrary() {
    const held = yield* Effect.forEach(entries, (entry) => heldIndex(scope, entry), {
      concurrency: 1,
    });
    const missing = pipe(
      Arr.zip(entries, held),
      Arr.filter(([, found]) => Option.isNone(found)),
      Arr.map(([entry]) => entry),
    );
    const computed = yield* computedIndexes(scope, missing, checkerOf);
    return mergeIndexes(
      pipe(
        Arr.zip(entries, held),
        Arr.flatMap(([entry, found]) =>
          found.pipe(
            Option.orElse(() => Option.fromUndefinedOr(computed.get(entry.declarationsPath))),
            Option.toArray,
          ),
        ),
      ),
    );
  });
