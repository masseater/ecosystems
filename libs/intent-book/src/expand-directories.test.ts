import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Effect, FileSystem, Path, String as Str } from "effect";
import { expect } from "vite-plus/test";

import { expandDirectories } from "./expand-directories.ts";

/**
 * Scoped temporary directory with two subdirectories and a plain file under one parent.
 * @hime5 intent-book.test.expand-directories.temp-root
 */
const tempRoot = Effect.gen(function* tempRoot() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  yield* fileSystem.makeDirectory(path.join(root, "scope/a"), { recursive: true });
  yield* fileSystem.makeDirectory(path.join(root, "scope/b"), { recursive: true });
  yield* fileSystem.writeFileString(path.join(root, "scope/file.txt"), "not a directory");
  return root;
});

/**
 * Checks that a glob expands to the directories it matches in order, skipping files.
 * @hime5 intent-book.test.expand-directories.expands-pattern
 */
const expandsPatternToDirectories = Effect.gen(function* expandsPatternToDirectories() {
  const root = yield* tempRoot;
  const found = yield* expandDirectories([`${root}/scope/*`]);

  expect(found).toStrictEqual([`${root}/scope/a`, `${root}/scope/b`]);
}).pipe(Effect.scoped);

/**
 * Checks that directories given without a pattern stay in the given order.
 * @hime5 intent-book.test.expand-directories.keeps-plain-directories
 */
const keepsPlainDirectories = Effect.gen(function* keepsPlainDirectories() {
  const root = yield* tempRoot;
  const found = yield* expandDirectories([`${root}/scope/b`, `${root}/scope/a`]);

  expect(found).toStrictEqual([`${root}/scope/b`, `${root}/scope/a`]);
}).pipe(Effect.scoped);

/**
 * Checks that a pattern matching nothing is kept so the later read reports it.
 * @hime5 intent-book.test.expand-directories.keeps-unmatched-pattern
 */
const keepsUnmatchedPattern = Effect.gen(function* keepsUnmatchedPattern() {
  const root = yield* tempRoot;
  const found = yield* expandDirectories([`${root}/missing/*`]);

  expect(found).toStrictEqual([`${root}/missing/*`]);
}).pipe(Effect.scoped);

/**
 * Checks that a symlinked directory resolving to an already listed one is not listed again.
 * @hime5 intent-book.test.expand-directories.lists-once-across-links
 */
const listsOnePackageOnceAcrossLinks = Effect.gen(function* listsOnePackageOnceAcrossLinks() {
  const fileSystem = yield* FileSystem.FileSystem;
  const root = yield* tempRoot;
  const real = yield* fileSystem.realPath(root);
  yield* fileSystem.symlink(`${real}/scope/a`, `${real}/scope/link`);
  const found = yield* expandDirectories([`${real}/scope/a`, `${real}/scope/*`]);

  expect(found).toStrictEqual([`${real}/scope/a`, `${real}/scope/b`]);
}).pipe(Effect.scoped);

/**
 * Checks that a relative pattern reaching above the working directory still expands.
 * @hime5 intent-book.test.expand-directories.expands-above-working-directory
 */
const expandsPatternAboveWorkingDirectory = Effect.gen(
  function* expandsPatternAboveWorkingDirectory() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* tempRoot;
    const real = yield* fileSystem.realPath(root);
    const relative = path.relative(process.cwd(), `${real}/scope`);
    const found = yield* expandDirectories([`${relative}/*`]);

    expect(Str.startsWith("..")(relative)).toBe(true);
    expect(found).toStrictEqual([`${real}/scope/a`, `${real}/scope/b`]);
  },
).pipe(Effect.scoped);

/**
 * Checks that a directory both named and matched by a pattern appears once.
 * @hime5 intent-book.test.expand-directories.drops-duplicates
 */
const dropsDuplicates = Effect.gen(function* dropsDuplicates() {
  const root = yield* tempRoot;
  const found = yield* expandDirectories([`${root}/scope/a`, `${root}/scope/*`]);

  expect(found).toStrictEqual([`${root}/scope/a`, `${root}/scope/b`]);
}).pipe(Effect.scoped);

layer(nodeServices)("expandDirectories", (it) => {
  it.effect(
    "expands a pattern to the directories it matches, in order",
    () => expandsPatternToDirectories,
  );

  it.effect("keeps a plain directory as given", () => keepsPlainDirectories);

  it.effect(
    "keeps a pattern that matches nothing so the read reports it",
    () => keepsUnmatchedPattern,
  );

  it.effect(
    "expands a pattern that climbs above the working directory",
    () => expandsPatternAboveWorkingDirectory,
  );

  it.effect("lists a directory once", () => dropsDuplicates);

  it.effect("lists a package once when links lead to it", () => listsOnePackageOnceAcrossLinks);
});
