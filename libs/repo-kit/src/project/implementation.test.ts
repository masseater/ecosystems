import { layer } from "@effect/vitest";
import { Array as Arr, Effect, String as Str, pipe } from "effect";
import { expect } from "vite-plus/test";

import { RepositoryFiles } from "#/repository-files.ts";
import { FixtureFiles, directoryWith, fixtureLayer } from "#/repository-fixtures.ts";

import { computedFingerprint, implementationOf } from "./implementation.ts";

/** @hime5 repo-kit.test.implementation.slice-file */
const SLICE_FILE = "src/features/owners/model/cache.ts";

/** @hime5 repo-kit.test.implementation.other-slice-file */
const OTHER_SLICE_FILE = "src/features/other/index.ts";

/** @hime5 repo-kit.test.implementation.package */
const PACKAGE = {
  "package.json": '{"name":"checker"}',
  "src/index.ts": "",
  "src/app/cli.ts": "",
  [SLICE_FILE]: "",
  "src/features/owners/index.ts": "",
  [OTHER_SLICE_FILE]: "",
  "src/entities/project/index.ts": "",
  "src/shared/lib/files.ts": "",
  "dist/cli.mjs": "",
  "node_modules/dep/package.json": '{"name":"dep"}',
  "node_modules/dep/index.d.ts": "",
};

const fingerprintedFrom = Effect.fn(function* fingerprintedFrom(moduleFile: string) {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith(PACKAGE);
  const implementation = yield* implementationOf(files.join(root, moduleFile));
  return pipe(
    implementation.files,
    Arr.map(([name]) => name),
    Arr.filter(Str.includes(".")),
  );
});

/** @hime5 repo-kit.test.implementation.fingerprints-only-its-slice */
const fingerprintsOnlyItsSliceAndLowerLayersFromSource = Effect.gen(
  function* fingerprintsOnlyItsSliceAndLowerLayersFromSource() {
    const names = yield* fingerprintedFrom(SLICE_FILE);

    expect(names).toStrictEqual([
      "src/entities/project/index.ts",
      "src/features/owners/index.ts",
      SLICE_FILE,
      "src/shared/lib/files.ts",
    ]);
  },
);

/** @hime5 repo-kit.test.implementation.fingerprints-the-bundle */
const fingerprintsTheBundleWhenPublished = Effect.gen(
  function* fingerprintsTheBundleWhenPublished() {
    const names = yield* fingerprintedFrom("dist/cli.mjs");

    expect(names).toStrictEqual(["dist/cli.mjs", "package.json"]);
  },
);

const implementationFrom = Effect.fn(function* implementationFrom(moduleFile: string) {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith(PACKAGE);
  const implementation = yield* implementationOf(files.join(root, moduleFile));
  return {
    names: pipe(
      implementation.files,
      Arr.map(([name]) => name),
      Arr.filter(Str.includes(".")),
    ),
    installed: implementation.installed,
  };
});

/** @hime5 repo-kit.test.implementation.fingerprints-from-source-root */
const fingerprintsFromSourceRoot = Effect.gen(function* fingerprintsFromSourceRoot() {
  const found = yield* implementationFrom("src/index.ts");

  expect(found).toStrictEqual({
    names: [
      "src/app/cli.ts",
      "src/entities/project/index.ts",
      OTHER_SLICE_FILE,
      "src/features/owners/index.ts",
      SLICE_FILE,
      "src/index.ts",
      "src/shared/lib/files.ts",
    ],
    installed: ["node_modules/dep"],
  });
});

/** @hime5 repo-kit.test.implementation.fingerprints-a-slice-root */
const fingerprintsSliceRoot = Effect.gen(function* fingerprintsSliceRoot() {
  const names = yield* fingerprintedFrom("src/features/owners/index.ts");

  expect(names).toStrictEqual([
    "src/entities/project/index.ts",
    "src/features/owners/index.ts",
    SLICE_FILE,
    "src/shared/lib/files.ts",
  ]);
});

/** @hime5 repo-kit.test.implementation.fingerprints-sibling-folders */
const fingerprintsSiblingFolders = Effect.gen(function* fingerprintsSiblingFolders() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": '{"name":"checker"}',
    "src/a/index.ts": "",
    "src/b/index.ts": "",
  });
  const implementation = yield* implementationOf(files.join(root, "src/a/index.ts"));
  const names = pipe(
    implementation.files,
    Arr.map(([name]) => name),
    Arr.filter(Str.includes(".")),
  );

  expect(names).toStrictEqual(["src/a/index.ts", "src/b/index.ts"]);
});

/** @hime5 repo-kit.test.implementation.fingerprints-a-nested-bundle */
const fingerprintsNestedBundle = Effect.gen(function* fingerprintsNestedBundle() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": '{"name":"bundle"}',
    "dist/cli.mjs": "",
    "dist/chunks/part.mjs": "",
  });
  const implementation = yield* implementationOf(files.join(root, "dist/chunks/part.mjs"));
  const names = pipe(
    implementation.files,
    Arr.map(([name]) => name),
    Arr.filter(Str.includes(".")),
  );

  expect(names).toStrictEqual(["dist/chunks/part.mjs", "dist/cli.mjs", "package.json"]);
});

const fingerprintAfterEditing = Effect.fn(function* fingerprintAfterEditing(edited: string) {
  const files = yield* RepositoryFiles;
  const fixtures = yield* FixtureFiles;
  const root = yield* directoryWith(PACKAGE);
  const slice = files.join(root, SLICE_FILE);
  const before = yield* computedFingerprint(slice);
  yield* fixtures.writeFile(files.join(root, edited), "export {};\n");
  const after = yield* computedFingerprint(slice);
  return { before, after };
});

/** @hime5 repo-kit.test.implementation.changes-when-the-slice-changes */
const changesWhenTheSliceChanges = Effect.gen(function* changesWhenTheSliceChanges() {
  const { before, after } = yield* fingerprintAfterEditing(SLICE_FILE);

  expect(after).not.toBe(before);
});

/** @hime5 repo-kit.test.implementation.stays-when-another-slice-changes */
const staysWhenAnotherSliceChanges = Effect.gen(function* staysWhenAnotherSliceChanges() {
  const { before, after } = yield* fingerprintAfterEditing(OTHER_SLICE_FILE);

  expect(after).toBe(before);
});

layer(fixtureLayer)("implementation fingerprint", (it) => {
  it.effect(
    "lists only its slice and the lower layers when it runs from source",
    () => fingerprintsOnlyItsSliceAndLowerLayersFromSource,
  );

  it.effect(
    "lists the source root and installed packages when the module sits directly under src",
    () => fingerprintsFromSourceRoot,
  );

  it.effect(
    "lists only its slice when the module sits directly in the slice directory",
    () => fingerprintsSliceRoot,
  );

  it.effect(
    "lists the bundle when it runs from a published package",
    () => fingerprintsTheBundleWhenPublished,
  );

  it.effect(
    "lists sibling folders under src when the module sits outside the feature layer",
    () => fingerprintsSiblingFolders,
  );

  it.effect(
    "lists the whole bundle when the module sits in a subdirectory of the bundle",
    () => fingerprintsNestedBundle,
  );

  it.effect("changes when a file of the slice changes", () => changesWhenTheSliceChanges);

  it.effect("stays the same when another slice changes", () => staysWhenAnotherSliceChanges);
});
