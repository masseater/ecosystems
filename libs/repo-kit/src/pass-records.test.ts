import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Option, String as Str } from "effect";
import { expect } from "vite-plus/test";

import { RepositoryFiles } from "#/repository-files.ts";
import { directoryWith, fixtureLayer } from "#/repository-fixtures.ts";

import { contentKey, keepOnly, recordsIn } from "./pass-records.ts";

/** @hime5 repo-kit.test.pass-records.present-digest */
const PRESENT_DIGEST = "f265a8fd39d0ca1927cb926987cae5084fd18053473ae62fb379d2bd2227587a";

/** @hime5 repo-kit.test.pass-records.missing-digest */
const MISSING_DIGEST = "86334fdaccb5f402c2e08016ce983fac5ddbab0a19cff1e8de7405d56cfd2e45";

/** @hime5 repo-kit.test.pass-records.other-digest */
const OTHER_DIGEST = "b931138d91c75b1cb44f47825bf40506914e638316af0158f36dbd178e82a391";

/** @hime5 repo-kit.test.pass-records.key-of-files-and-salt */
const keysFilesAndSalt = Effect.gen(function* keysFilesAndSalt() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({ "a.txt": "alpha\n", "empty.txt": "" });
  const entries = [
    ["a", files.join(root, "a.txt")] as const,
    ["empty", files.join(root, "empty.txt")] as const,
  ];
  const present = yield* contentKey(["salt"], entries);
  const repeated = yield* contentKey(["salt"], entries);
  const otherSalt = yield* contentKey(["other"], entries);

  expect({ present, repeated, otherSalt }).toStrictEqual({
    present: PRESENT_DIGEST,
    repeated: PRESENT_DIGEST,
    otherSalt: OTHER_DIGEST,
  });
});

/** @hime5 repo-kit.test.pass-records.key-of-missing-file */
const keysMissingFile = Effect.gen(function* keysMissingFile() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({ "a.txt": "alpha\n" });
  const missing = yield* contentKey(
    ["salt"],
    [
      ["a", files.join(root, "a.txt")],
      ["missing", files.join(root, "missing.txt")],
    ],
  );

  expect(missing).toBe(MISSING_DIGEST);
});

/** @hime5 repo-kit.test.pass-records.reads-cache-directory */
const readsCacheDirectory = Effect.gen(function* readsCacheDirectory() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({ "cache/keep": "", "cache/stale": "" });
  const directory = files.join(root, "cache");
  const read = yield* recordsIn(directory);
  const missing = yield* recordsIn(files.join(root, "absent"));

  expect({ directory, passed: Arr.sort(read.passed, Str.Order) }).toStrictEqual({
    directory,
    passed: ["keep", "stale"],
  });
  expect(missing.passed).toStrictEqual([]);
});

/** @hime5 repo-kit.test.pass-records.keeps-only-given-keys */
const keepsOnlyGivenKeys = Effect.gen(function* keepsOnlyGivenKeys() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({ "cache/keep": "", "cache/stale": "" });
  const directory = files.join(root, "cache");
  const read = yield* recordsIn(directory);
  yield* keepOnly(read, ["keep", "new"]);
  const after = yield* recordsIn(directory);
  const kept = yield* files.readFile(files.join(directory, "keep"));
  const written = yield* files.readFile(files.join(directory, "new"));
  const removed = yield* files.readFile(files.join(directory, "stale"));

  expect({
    passed: Arr.sort(after.passed, Str.Order),
    kept,
    written,
    removed,
  }).toStrictEqual({
    passed: ["keep", "new"],
    kept: Option.some(""),
    written: Option.some(""),
    removed: Option.none(),
  });
});

/** @hime5 repo-kit.test.pass-records.clears-all-keys */
const clearsAllKeys = Effect.gen(function* clearsAllKeys() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({ "cache/keep": "" });
  const directory = files.join(root, "cache");
  const read = yield* recordsIn(directory);
  yield* keepOnly(read, []);
  const cleared = yield* recordsIn(directory);

  expect(cleared.passed).toStrictEqual([]);
});

layer(fixtureLayer)("pass records", (it) => {
  it.effect("hashes the named files with the salt", () => keysFilesAndSalt);

  it.effect("hashes a missing file as an empty digest", () => keysMissingFile);

  it.effect("reads the cache directory", () => readsCacheDirectory);

  it.effect("keeps only the given keys", () => keepsOnlyGivenKeys);

  it.effect("clears the cache directory when no key is given", () => clearsAllKeys);
});
