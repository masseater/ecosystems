import { layer } from "@effect/vitest";
import { Array as Arr, Effect, String as Str } from "effect";
import { expect } from "vite-plus/test";

import { RepositoryFiles } from "./repository-files.ts";
import { FixtureFiles, fixtureLayer, gitRepositoryWith } from "./repository-fixtures.ts";
import { withSharedListings } from "./shared-listings.ts";

/** @hime5 repo-kit.test.shared-listings.fixture */
const FIXTURE: Readonly<Record<string, string>> = {
  ".gitignore": "node_modules\n",
  "kept.txt": "kept\n",
};

/** @hime5 repo-kit.test.shared-listings.listings */
interface Listings {
  readonly first: readonly string[];
  readonly afterOutsideWrite: readonly string[];
  readonly afterDependencyWrite: readonly string[];
  readonly afterOwnWrite: readonly string[];
}

const listingsAcrossWrites = (
  root: string,
): Effect.Effect<Listings, never, FixtureFiles | RepositoryFiles> =>
  Effect.gen(function* listings() {
    const fixtures = yield* FixtureFiles;
    const files = yield* RepositoryFiles;
    const first = yield* files.listedFiles(root);
    yield* fixtures.writeFile(files.join(root, "outside.txt"), "outside\n");
    const afterOutsideWrite = yield* files.listedFiles(root);
    yield* files.writeFile(files.join(root, "node_modules/.cache/tool/entry.json"), "{}\n");
    const afterDependencyWrite = yield* files.listedFiles(root);
    yield* files.writeFile(files.join(root, "own.txt"), "own\n");
    const afterOwnWrite = yield* Effect.map(files.listedFiles(root), Arr.sortBy(Str.Order));
    return { first, afterOutsideWrite, afterDependencyWrite, afterOwnWrite };
  });

/** @hime5 repo-kit.test.shared-listings.shares-until-a-write */
const sharesUntilAWrite = Effect.gen(function* sharesUntilAWrite() {
  const root = yield* gitRepositoryWith(FIXTURE);
  const seen = yield* withSharedListings(listingsAcrossWrites(root));

  expect(seen.afterOutsideWrite).toStrictEqual(seen.first);
  expect(seen.afterDependencyWrite).toStrictEqual(seen.first);
  expect(seen.afterOwnWrite).toStrictEqual([".gitignore", "kept.txt", "outside.txt", "own.txt"]);
});

layer(fixtureLayer, { excludeTestServices: true })("shared listings", (it) => {
  it.effect(
    "answers a listing from the first one until a file outside node_modules is written",
    () => sharesUntilAWrite,
  );
});
