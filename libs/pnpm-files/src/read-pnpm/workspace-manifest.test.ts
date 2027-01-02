import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Option, Path, pipe } from "effect";

import { readWorkspaceManifest, updateWorkspaceManifest } from "./workspace-manifest.ts";

/** @hime5 pnpm-files.test.workspace-manifest.round-trip */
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

/** @hime5 pnpm-files.test.workspace-manifest.names */
const NAMES = ["alpha", "beta", "gamma"];

/** @hime5 pnpm-files.test.workspace-manifest.keeps-every-change */
const keepsEveryChange = Effect.gen(function* keepsEveryChange() {
  const fileSystem = yield* FileSystem.FileSystem;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  yield* Effect.forEach(
    NAMES,
    (name) =>
      updateWorkspaceManifest(root, ({ overrides }) => ({
        overrides: { ...overrides, [name]: "1.0.0" },
      })),
    { concurrency: "unbounded" },
  );
  const manifest = yield* readWorkspaceManifest(root);
  const overrides = pipe(
    manifest,
    Option.map((read) => read.overrides),
  );

  expect(overrides).toStrictEqual(Option.some({ alpha: "1.0.0", beta: "1.0.0", gamma: "1.0.0" }));
}).pipe(Effect.scoped);

/** @hime5 pnpm-files.test.workspace-manifest.missing */
const missing = Effect.gen(function* missing() {
  const fileSystem = yield* FileSystem.FileSystem;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  const manifest = yield* readWorkspaceManifest(root);

  expect(Option.isNone(manifest)).toBe(true);
}).pipe(Effect.scoped);

/** @hime5 pnpm-files.test.workspace-manifest.nullish */
const nullish = Effect.gen(function* nullish() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  yield* fileSystem.writeFileString(path.join(root, "pnpm-workspace.yaml"), "# only a comment\n");
  const before = yield* readWorkspaceManifest(root);
  yield* updateWorkspaceManifest(root, ({ overrides }) => ({
    overrides: { ...overrides, alpha: "1.0.0" },
  }));
  const after = yield* readWorkspaceManifest(root);

  expect({
    before,
    after: pipe(
      after,
      Option.map(({ overrides }) => overrides),
    ),
  }).toStrictEqual({
    before: Option.none(),
    after: Option.some({ alpha: "1.0.0" }),
  });
}).pipe(Effect.scoped);

layer(nodeServices)("workspace manifest", (it) => {
  it.effect("reads and updates pnpm-workspace.yaml", () => roundTrip);

  it.effect("keeps every change made at the same time", () => keepsEveryChange);

  it.effect("returns none without pnpm-workspace.yaml", () => missing);

  it.effect("treats a comment-only manifest as empty", () => nullish);
});
