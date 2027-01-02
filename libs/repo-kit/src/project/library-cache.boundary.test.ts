import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Option, Schema, String as Str, pipe } from "effect";
import type { API } from "tsrs/sync";
import { expect } from "vite-plus/test";

import { RepositoryFiles } from "#/repository-files.ts";
import { directoryWith, fixtureLayer } from "#/repository-fixtures.ts";

import type { LibraryIndex } from "./library.ts";
import { openWorkspace, withIndexedProject } from "./project.ts";

const stringifyUnknown = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** @hime5 repo-kit.test.library-cache.exported-interfaces */
const EXPORTED_INTERFACES = 30;

/** @hime5 repo-kit.test.library-cache.step */
const STEP = 1;

/** @hime5 repo-kit.test.library-cache.single-length */
const SINGLE_LENGTH = 1;

/** @hime5 repo-kit.test.library-cache.lockfile-versions */
const LOCKFILE_VERSIONS = 2;

/** @hime5 repo-kit.test.library-cache.exports */
const EXPORTS = EXPORTED_INTERFACES + STEP;

/** @hime5 repo-kit.test.library-cache.stored-directory */
const STORED_DIRECTORY = "node_modules/.cache/repo-kit/library";

/** @hime5 repo-kit.test.library-cache.marker */
const MARKER = "@marker";

/** @hime5 repo-kit.test.library-cache.unimported-source */
const UNIMPORTED_SOURCE = "export const chosen = 1;\n";

/** @hime5 repo-kit.test.library-cache.imported-source */
const IMPORTED_SOURCE = 'import type { Mode } from "dep";\nexport const chosen: Mode = "alpha";\n';

/** @hime5 repo-kit.test.library-cache.corrupt-text */
const CORRUPT_TEXT = "{";

const declarations = (): string =>
  pipe(
    Arr.makeBy(
      EXPORTED_INTERFACES,
      (index) =>
        `export interface Shape${String(index)} { first${String(index)}: number; second${String(index)}: string }`,
    ),
    Arr.prepend('export type Mode = "alpha" | "beta";'),
    Arr.join("\n"),
  );

const fixtureConfig = Effect.fn(function* fixtureConfig(lockfile: string, source: string) {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": yield* stringifyUnknown({
      name: "fixture",
      dependencies: { dep: "1.0.0" },
    }),
    "pnpm-lock.yaml": lockfile,
    "tsconfig.json": yield* stringifyUnknown({
      compilerOptions: { strict: true, module: "nodenext", target: "esnext", noEmit: true },
      include: ["src"],
    }),
    "src/main.ts": source,
    "node_modules/dep/package.json": yield* stringifyUnknown({
      name: "dep",
      version: "1.0.0",
      types: "./index.d.ts",
    }),
    "node_modules/dep/index.d.ts": declarations(),
  });
  return { root, config: files.join(root, "tsconfig.json") };
});

const requestCountOf = (api: API): number => api.getTimingInfo().totals.requestCount;

const indexedIn = Effect.fn(function* indexedIn(root: string, config: string) {
  const workspace = yield* openWorkspace(root, MARKER);
  const { api } = workspace.compiler;
  const indexing = yield* withIndexedProject(workspace)(config)((project) =>
    Effect.sync((): Indexing => ({
      library: project.library,
      requests: requestCountOf(api),
      programFiles: project.programFiles,
    })),
  );
  return Option.getOrThrow(indexing);
});

const storedFilesIn = Effect.fn(function* storedFilesIn(root: string) {
  const files = yield* RepositoryFiles;
  return yield* files.walkDirectory(files.join(root, STORED_DIRECTORY));
});

const duplicateFixture = Effect.fn(function* duplicateFixture(lockfile: string) {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": yield* stringifyUnknown({
      name: "fixture",
      dependencies: { dep: "1.0.0" },
    }),
    "pnpm-lock.yaml": lockfile,
    "tsconfig.json": yield* stringifyUnknown({
      compilerOptions: { strict: true, module: "nodenext", target: "esnext", noEmit: true },
      include: ["src"],
    }),
    "src/main.ts": 'import type { Mode } from "dep";\nexport const chosen: Mode = "alpha";\n',
    "node_modules/dep/package.json": yield* stringifyUnknown({
      name: "dep",
      version: "1.0.0",
      exports: {
        ".": { types: "./index.d.ts" },
        "./alias": { types: "./index.d.ts" },
      },
    }),
    "node_modules/dep/index.d.ts": 'export type Mode = "alpha" | "beta";\n',
  });
  return { root, config: files.join(root, "tsconfig.json") };
});

/** @hime5 repo-kit.test.library-cache.vocabulary-summary */
interface VocabularySummary {
  readonly specifier: string;
  readonly typeName: string;
  readonly values: readonly (string | number)[];
}

const vocabulariesOf = (library: LibraryIndex): readonly VocabularySummary[] =>
  pipe(
    library.vocabularies,
    Arr.map(({ specifier, typeName, vocabulary }) => ({
      specifier,
      typeName,
      values: vocabulary.values,
    })),
  );

/** @hime5 repo-kit.test.library-cache.declared-vocabularies */
const DECLARED_VOCABULARIES = [
  {
    specifier: "dep",
    typeName: "Mode",
    vocabulary: { values: ["alpha", "beta"], admitsUnnamedValues: false },
  },
  {
    specifier: "dep",
    typeName: '(typeof Choice)["Type"]',
    vocabulary: { values: ["no", "yes"], admitsUnnamedValues: false },
  },
];

/** @hime5 repo-kit.test.library-cache.declared-shapes */
const DECLARED_SHAPES = [
  {
    specifier: "dep",
    typeName: "Plain",
    form: "declared",
    propertyNames: ["first", "second"],
    declaration: { file: "node_modules/dep/index.d.ts", kind: 265, pos: 77 },
  },
  {
    specifier: "dep",
    typeName: "Tagged",
    form: "declared",
    propertyNames: ["type", "value"],
    declaration: { file: "node_modules/dep/index.d.ts", kind: 265, pos: 134 },
  },
  {
    specifier: "dep",
    typeName: '(typeof Box)["Type"]',
    form: "schema",
    propertyNames: ["left", "right"],
    declaration: { file: "node_modules/dep/index.d.ts", kind: 261, pos: 284 },
  },
  {
    specifier: "dep",
    typeName: "Outer.Nested",
    form: "declared",
    propertyNames: ["x"],
    declaration: { file: "node_modules/dep/index.d.ts", kind: 265, pos: 384 },
  },
];

const declarationsFixture = Effect.fn(function* declarationsFixture(declarationText: string) {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": yield* stringifyUnknown({
      name: "fixture",
      dependencies: { dep: "1.0.0" },
    }),
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
    "tsconfig.json": yield* stringifyUnknown({
      compilerOptions: { strict: true, module: "nodenext", target: "esnext", noEmit: true },
      include: ["src"],
    }),
    "src/main.ts": "export const main = 1;\n",
    "node_modules/dep/package.json": yield* stringifyUnknown({
      name: "dep",
      version: "1.0.0",
      types: "./index.d.ts",
    }),
    "node_modules/dep/index.d.ts": declarationText,
  });
  return { root, config: files.join(root, "tsconfig.json") };
});

const shapesIn = Effect.fn(function* shapesIn(root: string, library: LibraryIndex) {
  const files = yield* RepositoryFiles;
  return pipe(
    library.shapes,
    Arr.map(({ specifier, typeName, form, propertyNames, declaration }) => ({
      specifier,
      typeName,
      form,
      propertyNames,
      declaration: {
        file: files.relative(root, declaration.file),
        kind: declaration.kind,
        pos: declaration.pos,
      },
    })),
  );
});

/** @hime5 repo-kit.test.library-cache.indexes-declared-schema-namespace-and-tags */
const indexesDeclaredSchemaNamespaceAndTags = Effect.gen(
  function* indexesDeclaredSchemaNamespaceAndTags() {
    const { root, config } = yield* declarationsFixture(
      'export type Mode = "alpha" | "beta";\n' +
        "export interface Generic<T> { value: T }\n" +
        "export interface Plain { first: string; second: number }\n" +
        'export interface Tagged { readonly type: "Tagged"; value: string }\n' +
        'export declare const Choice: { readonly Type: "yes" | "no" };\n' +
        "export declare const Box: { readonly Type: { readonly left: string; readonly right: number } };\n" +
        "export namespace Outer { export interface Nested { x: string } }\n",
    );
    const indexing = yield* indexedIn(root, config).pipe(Effect.scoped);
    const shapes = yield* shapesIn(root, indexing.library).pipe(Effect.scoped);

    expect({
      vocabularies: indexing.library.vocabularies,
      shapes,
      typeNames: indexing.library.typeNames,
      tagNames: indexing.library.tagNames,
    }).toStrictEqual({
      vocabularies: DECLARED_VOCABULARIES,
      shapes: DECLARED_SHAPES,
      typeNames: ["Mode", "Generic", "Plain", "Tagged", "Nested"],
      tagNames: ["Tagged"],
    });
  },
);

/** @hime5 repo-kit.test.library-cache.indexes-export-assignment-namespace */
const indexesExportAssignmentNamespace = Effect.gen(function* indexesExportAssignmentNamespace() {
  const { root, config } = yield* declarationsFixture(
    "declare namespace Foo { export interface Bar { x: string } }\nexport = Foo;\n",
  );
  const indexing = yield* indexedIn(root, config).pipe(Effect.scoped);
  const shapes = yield* shapesIn(root, indexing.library).pipe(Effect.scoped);

  expect(shapes).toStrictEqual([
    {
      specifier: "dep",
      typeName: "Foo.Bar",
      form: "declared",
      propertyNames: ["x"],
      declaration: { file: "node_modules/dep/index.d.ts", kind: 265, pos: 23 },
    },
  ]);
  expect(indexing.library.vocabularies).toStrictEqual([]);
  expect(indexing.library.typeNames).toStrictEqual(["Bar"]);
  expect(indexing.library.tagNames).toStrictEqual([]);
});

/** @hime5 repo-kit.test.library-cache.indexes-shared-declaration-after-computing */
const indexesSharedDeclarationAfterComputing = Effect.gen(
  function* indexesSharedDeclarationAfterComputing() {
    const { root, config } = yield* duplicateFixture("lockfileVersion: '9.0'\n");
    const indexing = yield* indexedIn(root, config).pipe(Effect.scoped);

    expect(vocabulariesOf(indexing.library)).toStrictEqual([
      { specifier: "dep", typeName: "Mode", values: ["alpha", "beta"] },
      { specifier: "dep/alias", typeName: "Mode", values: ["alpha", "beta"] },
    ]);
  },
);

/** @hime5 repo-kit.test.library-cache.indexes-shared-declaration-from-memory */
const indexesSharedDeclarationFromMemory = Effect.gen(
  function* indexesSharedDeclarationFromMemory() {
    const { root, config } = yield* duplicateFixture("lockfileVersion: '9.0'\n");
    const workspace = yield* openWorkspace(root, MARKER);
    const indexing = yield* withIndexedProject(workspace)(config)((project) =>
      Effect.succeed(project.library),
    ).pipe(Effect.map(Option.getOrThrow));
    const fromMemory = yield* withIndexedProject(workspace)(config)((project) =>
      Effect.succeed(project.library),
    ).pipe(Effect.map(Option.getOrThrow));

    expect(vocabulariesOf(indexing)).toStrictEqual([
      { specifier: "dep", typeName: "Mode", values: ["alpha", "beta"] },
      { specifier: "dep/alias", typeName: "Mode", values: ["alpha", "beta"] },
    ]);
    expect(vocabulariesOf(fromMemory)).toStrictEqual(vocabulariesOf(indexing));
  },
).pipe(Effect.scoped);

/** @hime5 repo-kit.test.library-cache.indexes-shared-declaration-from-disk */
const indexesSharedDeclarationFromDisk = Effect.gen(function* indexesSharedDeclarationFromDisk() {
  const { root, config } = yield* duplicateFixture("lockfileVersion: '9.0'\n");
  yield* indexedIn(root, config).pipe(Effect.scoped);
  const fromDisk = yield* indexedIn(root, config).pipe(Effect.scoped);

  expect(vocabulariesOf(fromDisk.library)).toStrictEqual([
    { specifier: "dep", typeName: "Mode", values: ["alpha", "beta"] },
    { specifier: "dep/alias", typeName: "Mode", values: ["alpha", "beta"] },
  ]);
});

/** @hime5 repo-kit.test.library-cache.indexing */
interface Indexing {
  readonly library: LibraryIndex;
  readonly requests: number;
  readonly programFiles: readonly string[];
}

/** @hime5 repo-kit.test.library-cache.indexes-in-batches */
const indexesInBatches = Effect.gen(function* indexesInBatches() {
  const { root, config } = yield* fixtureConfig("lockfileVersion: '9.0'\n", IMPORTED_SOURCE);
  const indexing = yield* indexedIn(root, config).pipe(Effect.scoped);

  expect(indexing.library.shapes).toHaveLength(EXPORTED_INTERFACES);
  expect(indexing.library.typeNames).toHaveLength(EXPORTS);
  expect(
    pipe(
      indexing.library.vocabularies,
      Arr.map(({ vocabulary }) => vocabulary.values),
    ),
  ).toStrictEqual([["alpha", "beta"]]);
  expect(indexing.requests).toBeLessThan(EXPORTS);
});

/** @hime5 repo-kit.test.library-cache.output-schema-name */
const indexesOutputSchemaName = Effect.gen(function* indexesOutputSchemaName() {
  const { root, config } = yield* declarationsFixture(
    'export declare const Out: { readonly _output: "on" | "off" };\n',
  );
  const indexing = yield* indexedIn(root, config).pipe(Effect.scoped);

  expect(indexing.library.vocabularies).toStrictEqual([
    {
      specifier: "dep",
      typeName: '(typeof Out)["_output"]',
      vocabulary: { values: ["off", "on"], admitsUnnamedValues: false },
    },
  ]);
});

/** @hime5 repo-kit.test.library-cache.option-set-count */
const OPTION_SET_COUNT = 2;

/** @hime5 repo-kit.test.library-cache.keys-by-options */
const keysTheStoredIndexByOptions = Effect.gen(function* keysTheStoredIndexByOptions() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
    "package.json": yield* stringifyUnknown({
      name: "fixture",
      dependencies: { dep: "1.0.0" },
    }),
    "tsconfig.strict.json": yield* stringifyUnknown({
      compilerOptions: { strict: true, module: "nodenext", target: "esnext", noEmit: true },
      include: ["src"],
    }),
    "tsconfig.loose.json": yield* stringifyUnknown({
      compilerOptions: { strict: false, module: "nodenext", target: "esnext", noEmit: true },
      include: ["src"],
    }),
    "src/main.ts": "export const main = 1;\n",
    "node_modules/dep/package.json": yield* stringifyUnknown({
      name: "dep",
      version: "1.0.0",
      types: "./index.d.ts",
    }),
    "node_modules/dep/index.d.ts": 'export type Mode = "alpha" | "beta";\n',
  });
  const workspace = yield* openWorkspace(root, MARKER);
  yield* withIndexedProject(workspace)(files.join(root, "tsconfig.strict.json"))(() => Effect.void);
  yield* withIndexedProject(workspace)(files.join(root, "tsconfig.loose.json"))(() => Effect.void);
  const stored = yield* storedFilesIn(root);

  expect(stored).toHaveLength(OPTION_SET_COUNT);
}).pipe(Effect.scoped);

/** @hime5 repo-kit.test.library-cache.reuses-stored-index */
const reusesTheStoredIndex = Effect.gen(function* reusesTheStoredIndex() {
  const { root, config } = yield* fixtureConfig("lockfileVersion: '9.0'\n", IMPORTED_SOURCE);
  const cold = yield* indexedIn(root, config).pipe(Effect.scoped);
  const warm = yield* indexedIn(root, config).pipe(Effect.scoped);
  const stored = yield* storedFilesIn(root);

  expect(warm.library).toStrictEqual(cold.library);
  expect(warm.requests).toBeLessThan(cold.requests);
  expect(stored).toHaveLength(SINGLE_LENGTH);
});

/** @hime5 repo-kit.test.library-cache.recomputes-corrupt-file */
const recomputesACorruptFile = Effect.gen(function* recomputesACorruptFile() {
  const files = yield* RepositoryFiles;
  const { root, config } = yield* fixtureConfig("lockfileVersion: '9.0'\n", IMPORTED_SOURCE);
  const cold = yield* indexedIn(root, config).pipe(Effect.scoped);
  const stored = yield* storedFilesIn(root);
  yield* Effect.forEach(
    stored,
    (name) => files.writeFile(files.join(root, STORED_DIRECTORY, name), CORRUPT_TEXT),
    { concurrency: 1, discard: true },
  );
  const recomputed = yield* indexedIn(root, config).pipe(Effect.scoped);

  expect(recomputed.library).toStrictEqual(cold.library);
  expect(recomputed.requests).toBeGreaterThanOrEqual(cold.requests);
});

/** @hime5 repo-kit.test.library-cache.keys-by-lockfile */
const keysTheStoredIndexByTheLockfile = Effect.gen(function* keysTheStoredIndexByTheLockfile() {
  const files = yield* RepositoryFiles;
  const { root, config } = yield* fixtureConfig("lockfileVersion: '9.0'\n", IMPORTED_SOURCE);
  yield* indexedIn(root, config).pipe(Effect.scoped);
  yield* files.writeFile(files.join(root, "pnpm-lock.yaml"), "lockfileVersion: '9.1'\n");
  yield* indexedIn(root, config).pipe(Effect.scoped);
  const stored = yield* storedFilesIn(root);

  expect(stored).toHaveLength(LOCKFILE_VERSIONS);
});

/** @hime5 repo-kit.test.library-cache.keys-by-installed-packages */
const keysTheStoredIndexByTheInstalledPackages = Effect.gen(
  function* keysTheStoredIndexByTheInstalledPackages() {
    const files = yield* RepositoryFiles;
    const { root, config } = yield* fixtureConfig("lockfileVersion: '9.1'\n", IMPORTED_SOURCE);
    yield* indexedIn(root, config).pipe(Effect.scoped);
    yield* files.writeFile(
      files.join(root, "node_modules/dep/index.d.ts"),
      'export type Mode = "alpha" | "gamma";\n',
    );
    yield* files.writeFile(
      files.join(root, "node_modules/.pnpm/lock.yaml"),
      "lockfileVersion: '9.1'\n",
    );
    const { library } = yield* indexedIn(root, config).pipe(Effect.scoped);

    expect(
      pipe(
        library.vocabularies,
        Arr.map(({ vocabulary }) => vocabulary.values),
      ),
    ).toStrictEqual([["alpha", "gamma"]]);
  },
);

/** @hime5 repo-kit.test.library-cache.indexes-unimported-dependency */
const indexesAnUnimportedDependency = Effect.gen(function* indexesAnUnimportedDependency() {
  const { root, config } = yield* fixtureConfig("lockfileVersion: '9.0'\n", UNIMPORTED_SOURCE);
  const imported = yield* fixtureConfig("lockfileVersion: '9.0'\n", IMPORTED_SOURCE);
  const indexing = yield* indexedIn(root, config).pipe(Effect.scoped);
  const expected = yield* indexedIn(imported.root, imported.config).pipe(Effect.scoped);

  const holdsDependency = pipe(
    indexing.programFiles,
    Arr.some(Str.endsWith("/node_modules/dep/index.d.ts")),
  );

  expect(holdsDependency).toBe(false);
  expect(indexing.library.typeNames).toStrictEqual(expected.library.typeNames);
  expect(indexing.library.shapes).toHaveLength(EXPORTED_INTERFACES);
});

layer(fixtureLayer)("library cache", (it) => {
  it.effect(
    "indexes a dependency the project does not import without adding it to the program",
    () => indexesAnUnimportedDependency,
  );

  it.effect("indexes a dependency in fewer requests than it has exports", () => indexesInBatches);

  it.effect("reuses the stored index in a new compiler", () => reusesTheStoredIndex);

  it.effect("recomputes the index when the stored file is corrupt", () => recomputesACorruptFile);

  it.effect("stores one index per lockfile", () => keysTheStoredIndexByTheLockfile);

  it.effect("stores one index per compiler option set", () => keysTheStoredIndexByOptions);

  it.effect(
    "indexes a dependency again after an install that changed it under the same lockfile",
    () => keysTheStoredIndexByTheInstalledPackages,
  );
});

layer(fixtureLayer)("library cache shared declarations and shapes", (it) => {
  it.effect(
    "indexes both subpaths that share a declaration file right after computing",
    () => indexesSharedDeclarationAfterComputing,
  );

  it.effect(
    "indexes both subpaths that share a declaration file from the memory cache",
    () => indexesSharedDeclarationFromMemory,
  );

  it.effect(
    "indexes both subpaths that share a declaration file when read from disk",
    () => indexesSharedDeclarationFromDisk,
  );

  it.effect(
    "indexes declared types, schema values, namespaces, generic types and tags",
    () => indexesDeclaredSchemaNamespaceAndTags,
  );

  it.effect(
    "indexes the value of an export assignment namespace",
    () => indexesExportAssignmentNamespace,
  );

  it.effect(
    "names a schema value after the _output property it matched",
    () => indexesOutputSchemaName,
  );
});
