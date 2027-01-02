import { JSON_EXTENSION } from "@r_masseater/glossary";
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
import { SyntaxKind } from "tsrs/ast";
import type { Checker, ParsedCommandLine } from "tsrs/sync";

import type { DependencyEntry } from "#/dependency-entry.ts";
import { lockedPackages } from "#/locked-packages.ts";
import { RepositoryFiles, cacheDirectoryOf } from "#/repository-files.ts";

import { implementationFingerprint } from "./implementation.ts";
import { SHAPE_FORM, indexOfEntry, mergeIndexes } from "./library.ts";
import type { LibraryIndex } from "./library.ts";

/** @hime5 repo-kit.library-cache.tool-name */
const TOOL_NAME = "repo-kit";

/** @hime5 repo-kit.library-cache.directory */
const LIBRARY_DIRECTORY = "library";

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
  form: Schema.Literals([SHAPE_FORM.declared, SHAPE_FORM.schema]),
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

export const optionsKeyOf = Effect.fn(function* optionsKeyOf(
  options: ParsedCommandLine["options"],
): Effect.fn.Return<string, never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  const named = yield* Schema.decodeUnknownEffect(OptionsRecord)(options).pipe(Effect.orDie);
  const stable = pipe(
    Rec.toEntries(named),
    Arr.filter(([name]) => !PATH_OPTIONS.has(name)),
    Arr.sortBy(Order.mapInput(Order.String, entryName)),
  );
  const text = yield* Schema.encodeEffect(OptionsJson)(stable).pipe(Effect.orDie);
  return yield* files.hash(text);
});

const readFingerprint = Effect.fn(function* readFingerprint(
  root: string,
): Effect.fn.Return<Option.Option<string>, never, RepositoryFiles> {
  const packages = yield* lockedPackages(root);
  const implementation = yield* implementationFingerprint(import.meta.filename);
  return pipe(
    packages,
    Option.map((held) => `${implementation}${SEPARATOR}${held}`),
  );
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

const storedFile = Effect.fn(function* storedFile(
  place: StoredPlace,
  identity: string,
): Effect.fn.Return<string, never, RepositoryFiles> {
  const files = yield* RepositoryFiles;
  const name = yield* files.hash(identity);
  return files.join(
    place.scope.root,
    ...cacheDirectoryOf(TOOL_NAME),
    place.directory,
    `${name}${JSON_EXTENSION}`,
  );
});

export const readStoredAs = <Stored extends Identified>(
  place: StoredPlace,
  codec: Schema.Codec<Stored, string>,
): ((identity: string) => Effect.Effect<Option.Option<Stored>, never, RepositoryFiles>) =>
  Effect.fn(function* readIndex(
    identity: string,
  ): Effect.fn.Return<Option.Option<Stored>, never, RepositoryFiles> {
    const files = yield* RepositoryFiles;
    const text = yield* storedFile(place, identity).pipe(Effect.flatMap(files.readFile));
    return pipe(
      text,
      Option.flatMap(Schema.decodeUnknownOption(codec)),
      Option.filter((stored) => stored.identity === identity),
    );
  });

export const writeStoredAs = <Stored extends Identified>(
  place: StoredPlace,
  codec: Schema.Codec<Stored, string>,
): ((stored: Stored) => Effect.Effect<void, never, RepositoryFiles>) =>
  Effect.fn(function* writeIndex(stored: Stored): Effect.fn.Return<void, never, RepositoryFiles> {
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

const computedIndex = (
  scope: LibraryScope,
  checker: Checker,
): ((entry: DependencyEntry) => Effect.Effect<LibraryIndex, never, RepositoryFiles>) =>
  Effect.fn(function* computeIndex(
    entry: DependencyEntry,
  ): Effect.fn.Return<LibraryIndex, never, RepositoryFiles> {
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

export const libraryIndexOf = Effect.fn(function* libraryIndexOf(
  scope: LibraryScope,
  entries: readonly DependencyEntry[],
  checkerOf: Effect.Effect<Checker, never, Scope.Scope>,
): Effect.fn.Return<LibraryIndex, never, RepositoryFiles> {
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
