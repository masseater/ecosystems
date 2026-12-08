import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Option, Path, pipe } from "effect";

import { readWorkspaceManifest, updateWorkspaceManifest } from "./workspace-manifest.ts";

/**
 * Checks that overrides written to pnpm-workspace.yaml are read back together with the existing
 * packages.
 * @hime5 node-repo.test.workspace-manifest.round-trip
 */
const roundTrip = Effect.gen(function* roundTrip() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  yield* fileSystem.writeFileString(
    path.join(root, "pnpm-workspace.yaml"),
    "packages:\n  - libs/*\n",
  );
  yield* updateWorkspaceManifest(root, { overrides: { alpha: "1.0.0" } });
  const manifest = yield* readWorkspaceManifest(root);
  const read = pipe(
    manifest,
    Option.map(({ packages, overrides }) => ({ packages, overrides })),
  );

  expect(read).toStrictEqual(Option.some({ packages: ["libs/*"], overrides: { alpha: "1.0.0" } }));
}).pipe(Effect.scoped);

/**
 * Checks that reading a directory without pnpm-workspace.yaml gives none.
 * @hime5 node-repo.test.workspace-manifest.missing
 */
const missing = Effect.gen(function* missing() {
  const fileSystem = yield* FileSystem.FileSystem;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  const manifest = yield* readWorkspaceManifest(root);

  expect(Option.isNone(manifest)).toBe(true);
}).pipe(Effect.scoped);

layer(nodeServices)("workspace manifest", (it) => {
  it.effect("reads and updates pnpm-workspace.yaml", () => roundTrip);

  it.effect("returns none without pnpm-workspace.yaml", () => missing);
});
