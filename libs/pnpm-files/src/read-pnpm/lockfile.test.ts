import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { describe, expect, it, layer } from "@effect/vitest";
import { Effect, FileSystem, Option, Path, pipe } from "effect";

import { depPathsOf, lockedGraph, lockedPackageIds, readWantedLockfile } from "./lockfile.ts";
import { PnpmUnreadable } from "./unreadable.ts";

describe("lockfile", () => {
  it("turns resolved references into dependency paths", () => {
    expect(depPathsOf({ alpha: "1.0.0", beta: "link:../beta" })).toStrictEqual(["alpha@1.0.0"]);
  });
});

/** @hime5 pnpm-files.test.lockfile.text */
const LOCKFILE_TEXT = `lockfileVersion: '9.0'
importers:
  .:
    dependencies:
      alpha:
        specifier: 1.0.0
        version: 1.0.0
  packages/a:
    dependencies:
      beta:
        specifier: link:../beta
        version: link:../beta
packages:
  alpha@1.0.0:
    resolution: {integrity: sha512-alpha}
  beta@1.0.0:
    resolution: {integrity: sha512-beta}
snapshots:
  alpha@1.0.0:
    dependencies:
      gamma: 1.0.0
  beta@1.0.0: {}
  gamma@1.0.0: {}
`;

/** @hime5 pnpm-files.test.lockfile.missing */
const missing = Effect.gen(function* missing() {
  const fileSystem = yield* FileSystem.FileSystem;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  const lockfile = yield* readWantedLockfile(root);
  const ids = yield* lockedPackageIds(root);
  const graph = yield* lockedGraph(root);

  expect({ lockfile, ids, graph }).toStrictEqual({
    lockfile: Option.none(),
    ids: Option.none(),
    graph: Option.none(),
  });
}).pipe(Effect.scoped);

/** @hime5 pnpm-files.test.lockfile.graph */
const graph = Effect.gen(function* graph() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  yield* fileSystem.writeFileString(path.join(root, "pnpm-lock.yaml"), LOCKFILE_TEXT);
  const lockfile = yield* readWantedLockfile(root);
  const ids = yield* lockedPackageIds(root);
  const nodes = yield* lockedGraph(root);

  expect({
    version: pipe(
      lockfile,
      Option.map(({ lockfileVersion }) => lockfileVersion),
    ),
    ids,
    nodes,
  }).toStrictEqual({
    version: Option.some("9.0"),
    ids: Option.some(["alpha@1.0.0", "beta@1.0.0", "gamma@1.0.0"]),
    nodes: Option.some([
      { id: "package.json", dependencies: ["alpha@1.0.0"] },
      { id: "packages/a/package.json", dependencies: [] },
      { id: "alpha@1.0.0", dependencies: ["gamma@1.0.0"] },
      { id: "beta@1.0.0", dependencies: [] },
      { id: "gamma@1.0.0", dependencies: [] },
    ]),
  });
}).pipe(Effect.scoped);

/** @hime5 pnpm-files.test.lockfile.unreadable */
const unreadable = Effect.gen(function* unreadable() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  yield* fileSystem.writeFileString(
    path.join(root, "pnpm-lock.yaml"),
    "lockfileVersion: '9.0'\nimporters: [\n",
  );
  const error = yield* Effect.flip(readWantedLockfile(root));

  expect(error).toBeInstanceOf(PnpmUnreadable);
}).pipe(Effect.scoped);

layer(nodeServices)("lockfile files", (withLockfile) => {
  withLockfile.effect("returns none without pnpm-lock.yaml", () => missing);

  withLockfile.effect("reads the importer and package graph", () => graph);

  withLockfile.effect("fails with PnpmUnreadable for a lockfile it cannot read", () => unreadable);
});
