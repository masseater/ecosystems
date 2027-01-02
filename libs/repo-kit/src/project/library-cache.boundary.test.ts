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

/** @hime5 repo-kit.test.library-cache.indexing */
interface Indexing {
  readonly library: LibraryIndex;
  readonly requests: number;
  readonly programFiles: readonly string[];
}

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

  it.effect(
    "indexes a dependency again after an install that changed it under the same lockfile",
    () => keysTheStoredIndexByTheInstalledPackages,
  );
});
