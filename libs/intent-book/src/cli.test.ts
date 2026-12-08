import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

/**
 * Time allowed for the command to build a whole documentation site in a child process.
 * @hime5 intent-book.test.cli.build-timeout
 */
const BUILD_TIMEOUT = 60_000;

/**
 * Runs the intent-book command on this package with flags and reports whether the landing page and
 * assets were written.
 */
const builtSite = Effect.fn("builtSite")(function* builtSite(flags: readonly string[]) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const root = path.resolve(import.meta.dirname, "..");
  const temporary = yield* fileSystem.makeTempDirectoryScoped();
  const out = path.join(temporary, "site");
  yield* spawner.string(
    ChildProcess.make("node", [
      path.join(root, "bin/intent-book.ts"),
      root,
      "--out",
      out,
      ...flags,
    ]),
  );
  const landing = yield* fileSystem.exists(path.join(out, "index.html"));
  const assets = yield* fileSystem.exists(path.join(out, "_intent-book/book.css"));
  return { landing, assets };
});

layer(nodeServices)("intent-book command", (it) => {
  it.effect(
    "writes a landing page by default and leaves it out with --no-landing",
    () =>
      Effect.gen(function* landing() {
        const standalone = yield* builtSite([]);
        const embedded = yield* builtSite(["--no-landing"]);

        expect({ standalone, embedded }).toStrictEqual({
          standalone: { landing: true, assets: true },
          embedded: { landing: false, assets: true },
        });
      }).pipe(Effect.scoped),
    BUILD_TIMEOUT,
  );
});
