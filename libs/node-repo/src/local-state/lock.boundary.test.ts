import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Option, Order, Path, Ref, Schema } from "effect";
import { TestClock } from "effect/testing";

import { localDirectory } from "./directory.ts";
import { once } from "./once.ts";

const taggedError = Schema.TaggedError;

class DownloadBroken extends taggedError<DownloadBroken, { readonly brand: unique symbol }>()(
  "DownloadBroken",
  {},
) {}

/** @hime5 node-repo.test.local-state.lock.callers */
const CALLERS = 4;

/** @hime5 node-repo.test.local-state.lock.initial-count */
const INITIAL_COUNT = 0;

/** @hime5 node-repo.test.local-state.lock.step */
const STEP = 1;

/** @hime5 node-repo.test.local-state.lock.single-fill */
const SINGLE_FILL = 1;

/** @hime5 node-repo.test.local-state.lock.not-a-database */
const NOT_A_DATABASE = "a text that is longer than the header of a database";

layer(nodeServices)("once", (it) => {
  it.effect("skips the work while another caller is at it, and runs it after", () =>
    Effect.gen(function* skips() {
      const fs = yield* FileSystem.FileSystem;
      const place = { in: yield* fs.makeTempDirectoryScoped(), name: "install" };
      const inner = yield* once(place, once(place, Effect.succeed("inner")));
      const later = yield* once(place, Effect.succeed("later"));

      expect(inner).toStrictEqual(Option.some(Option.none()));
      expect(later).toStrictEqual(Option.some("later"));
    }).pipe(Effect.scoped),
  );

  it.effect("lets the next caller in after the work failed", () =>
    Effect.gen(function* failedWork() {
      const fs = yield* FileSystem.FileSystem;
      const place = { in: yield* fs.makeTempDirectoryScoped(), name: "install" };
      const failure = yield* Effect.flip(once(place, DownloadBroken.make({})));
      const later = yield* once(place, Effect.succeed("later"));

      expect(failure).toBeInstanceOf(DownloadBroken);
      expect(later).toStrictEqual(Option.some("later"));
    }).pipe(Effect.scoped),
  );

  it.effect("keeps an install claim apart from a directory named install.lock", () =>
    Effect.gen(function* separated() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped();
      const directory = yield* localDirectory({
        in: root,
        name: "install.lock",
        fill: () => Effect.void,
      });
      const claimed = yield* once({ in: root, name: "install" }, Effect.succeed("done"));
      const ordinaryLock = yield* fs.exists(path.join(root, "install.lock"));

      expect({ directory, claimed, ordinaryLock }).toStrictEqual({
        directory: path.join(root, "install-ef03a057924c.lock"),
        claimed: Option.some("done"),
        ordinaryLock: true,
      });
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("once lock file names", (it) => {
  it.effect("keeps the lock files of once names at their old names", () =>
    Effect.gen(function* names() {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      yield* Effect.forEach(
        ["install", "a/b"],
        (name) => once({ in: root, name }, Effect.succeed("done")),
        { concurrency: 1, discard: true },
      );
      const files = yield* fs.readDirectory(root);

      expect(Arr.sort(files, Order.String)).toStrictEqual([
        "a-b-5d0df1e26e22.lock",
        "install.lock",
      ]);
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("callers of localDirectory at the same time", (it) => {
  it.effect("fills a directory once for callers that ask at the same time", () =>
    Effect.gen(function* fillsOnce() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped();
      const filled = yield* Ref.make(INITIAL_COUNT);
      const directory = localDirectory({
        in: root,
        name: "dictionary",
        fill: (into) =>
          Ref.update(filled, (count) => count + STEP).pipe(
            Effect.andThen(fs.writeFileString(`${into}/words`, "text")),
          ),
      });
      const found = yield* Effect.all(Arr.replicate(directory, CALLERS), {
        concurrency: "unbounded",
      });
      const text = yield* fs.readFileString(`${root}/dictionary/words`);
      const fills = yield* Ref.get(filled);

      expect({ found: Arr.dedupe(found), text, fills }).toStrictEqual({
        found: [path.join(root, "dictionary")],
        text: "text",
        fills: SINGLE_FILL,
      });
    }).pipe(Effect.scoped, TestClock.withLive),
  );
});

layer(nodeServices)("localDirectory", (it) => {
  it.effect("leaves nothing behind when the fill fails, so that the next caller fills it", () =>
    Effect.gen(function* failedFill() {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      const place = { in: root, name: "dictionary" };
      const failure = yield* Effect.flip(
        localDirectory({ ...place, fill: () => DownloadBroken.make({}) }),
      );
      const isThere = yield* fs.exists(`${root}/dictionary`);
      const directory = yield* localDirectory({ ...place, fill: () => Effect.void });
      const isFilled = yield* fs.exists(directory);

      expect(failure).toBeInstanceOf(DownloadBroken);
      expect(isThere).toBe(false);
      expect(isFilled).toBe(true);
    }).pipe(Effect.scoped),
  );

  it.effect("clears away what a run that was killed left while it filled the directory", () =>
    Effect.gen(function* killedFill() {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      yield* fs.makeDirectory(`${root}/dictionary.filling/left/dictionary`, { recursive: true });
      yield* localDirectory({ in: root, name: "dictionary", fill: () => Effect.void });
      const files = yield* fs.readDirectory(root);

      expect(Arr.sort(files, Order.String)).toStrictEqual(["dictionary", "dictionary.lock"]);
    }).pipe(Effect.scoped),
  );

  it.effect("creates an empty directory when it has nothing to be filled with", () =>
    Effect.gen(function* emptyDirectory() {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      const directory = yield* localDirectory({ in: root, name: "logs" });
      const files = yield* fs.readDirectory(directory);

      expect(files).toStrictEqual([]);
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("a directory named like the filling directory", (it) => {
  it.effect("keeps it apart from the filling directory of another name", () =>
    Effect.gen(function* fillingName() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped();
      const first = yield* localDirectory({
        in: root,
        name: "dictionary.filling",
        fill: (into) => fs.writeFileString(path.join(into, "keep"), "value"),
      });
      const second = yield* localDirectory({
        in: root,
        name: "dictionary",
        fill: (into) => fs.writeFileString(path.join(into, "words"), "text"),
      });
      const kept = yield* fs.readFileString(path.join(first, "keep"));
      const words = yield* fs.readFileString(path.join(second, "words"));

      expect({ first, second, kept, words }).toStrictEqual({
        first: path.join(root, "dictionary-d0f962561a42.filling"),
        second: path.join(root, "dictionary"),
        kept: "value",
        words: "text",
      });
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("a lock that cannot be used", (it) => {
  it.effect("fails with the lock it cannot use instead of taking it for another caller", () =>
    Effect.gen(function* brokenLock() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped();
      yield* fs.writeFileString(path.join(root, "install.lock"), NOT_A_DATABASE);
      const failure = yield* Effect.flip(
        once({ in: root, name: "install" }, Effect.succeed("done")),
      );

      expect(failure.message).toBe(
        `BadResource: localState.lock (${path.join(root, "install.lock")}): file is not a database`,
      );
    }).pipe(Effect.scoped),
  );

  it.effect("fails with the place that it cannot create", () =>
    Effect.gen(function* blockedPlace() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped();
      const file = path.join(root, "file");
      yield* fs.writeFileString(file, "");
      const failure = yield* Effect.flip(
        once({ in: file, name: "install" }, Effect.succeed("done")),
      );

      expect(failure.message).toBe(
        `BadResource: localState.lock (${path.join(file, "install.lock")}): AlreadyExists: FileSystem.makeDirectory (${file})`,
      );
    }).pipe(Effect.scoped),
  );

  it.effect("fails with the lock that it cannot open", () =>
    Effect.gen(function* unusableLock() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped();
      yield* fs.makeDirectory(path.join(root, "dictionary.lock"));
      const failure = yield* Effect.flip(
        localDirectory({ in: root, name: "dictionary", fill: () => Effect.void }),
      );

      expect(failure.message).toBe(
        `BadResource: localState.lock (${path.join(root, "dictionary.lock")}): unable to open database file`,
      );
    }).pipe(Effect.scoped),
  );
});
