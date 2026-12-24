import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Path, String as Str } from "effect";
import { expect } from "vite-plus/test";

import { writeSite } from "./write-site.ts";

/** @hime5 intent-book.test.write-site.pages */
const PAGES = [
  { path: "index.html", content: "<p>root</p>" },
  { path: "a/b/index.html", content: "<p>deep</p>" },
];

/** @hime5 intent-book.test.write-site.old-pages */
const OLD_PAGES = [...PAGES, { path: "old.html", content: "old" }];

/** @hime5 intent-book.test.write-site.temp-directory */
const tempDirectory = Effect.gen(function* tempDirectory() {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.makeTempDirectoryScoped();
});

/** @hime5 intent-book.test.write-site.writes-every-page */
const writesEveryPage = Effect.gen(function* writesEveryPage() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* tempDirectory;
  const out = path.join(root, "site");
  yield* writeSite(out, PAGES);
  const deep = yield* fileSystem.readFileString(path.join(out, "a/b/index.html"));

  expect(deep).toBe("<p>deep</p>");
}).pipe(Effect.scoped);

/** @hime5 intent-book.test.write-site.clears-earlier-build */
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

/** @hime5 intent-book.test.write-site.keeps-other-files */
const keepsOtherFiles = Effect.gen(function* keepsOtherFiles() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* tempDirectory;
  const note = path.join(root, "note.md");
  yield* fileSystem.writeFileString(note, "mine");
  const failure = yield* writeSite(root, PAGES).pipe(Effect.flip);
  const kept = yield* fileSystem.readFileString(note);

  expect(failure).toMatchObject({ _tag: "OtherFilesError", directory: root });
  expect(kept).toBe("mine");
}).pipe(Effect.scoped);

/** @hime5 intent-book.test.write-site.goes-on-after-a-kill */
const goesOnAfterAKill = Effect.gen(function* goesOnAfterAKill() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* tempDirectory;
  yield* writeSite(root, OLD_PAGES);
  yield* fileSystem.remove(path.join(root, "index.html"));
  yield* writeSite(root, PAGES);
  const written = yield* fileSystem.readDirectory(root);

  expect(Arr.sort(written, Str.Order)).toStrictEqual(["_intent-book", "a", "index.html"]);
}).pipe(Effect.scoped);

layer(nodeServices)("writeSite", (it) => {
  it.effect("refuses a directory with files that it did not write", () => keepsOtherFiles);

  it.effect("clears a build that stopped half way", () => goesOnAfterAKill);

  it.effect("writes every page under the output directory", () => writesEveryPage);

  it.effect("replaces the whole output directory on each build", () => clearsEarlierBuild);
});
