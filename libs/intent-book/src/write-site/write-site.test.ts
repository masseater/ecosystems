import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import { expect } from "vite-plus/test";

import { writeSite } from "./write-site.ts";

/** @hime5 intent-book.test.write-site.pages Site files at the root and in a nested folder, checking that missing directories are created. */
const PAGES = [
  { path: "index.html", content: "<p>root</p>" },
  { path: "a/b/index.html", content: "<p>deep</p>" },
];

/** @hime5 intent-book.test.write-site.old-pages An earlier build with an extra page that the next build must remove. */
const OLD_PAGES = [...PAGES, { path: "old.html", content: "old" }];

/** @hime5 intent-book.test.write-site.temp-directory Scoped empty folder each case writes its output under. */
const tempDirectory = Effect.gen(function* tempDirectory() {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.makeTempDirectoryScoped();
});

/** @hime5 intent-book.test.write-site.writes-every-page Checks that a page in a nested folder is written with its content. */
const writesEveryPage = Effect.gen(function* writesEveryPage() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* tempDirectory;
  const out = path.join(root, "site");
  yield* writeSite(out, PAGES);
  const deep = yield* fileSystem.readFileString(path.join(out, "a/b/index.html"));

  expect(deep).toBe("<p>deep</p>");
}).pipe(Effect.scoped);

/** @hime5 intent-book.test.write-site.clears-earlier-build Checks that a rebuild deletes pages left from the previous build and keeps the current ones. */
const clearsEarlierBuild = Effect.gen(function* clearsEarlierBuild() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* tempDirectory;
  const out = path.join(root, "site");
  yield* writeSite(out, OLD_PAGES);
  yield* writeSite(out, PAGES);
  const old = yield* fileSystem.exists(path.join(out, "old.html"));
  const current = yield* fileSystem.exists(path.join(out, "index.html"));

  expect(old).toBe(false);
  expect(current).toBe(true);
}).pipe(Effect.scoped);

layer(nodeServices)("writeSite", (it) => {
  it.effect("writes every page under the output directory", () => writesEveryPage);

  it.effect("replaces the whole output directory on each build", () => clearsEarlierBuild);
});
