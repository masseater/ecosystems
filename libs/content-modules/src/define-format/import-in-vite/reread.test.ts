import { Effect, String as Str } from "effect";
import { expect, test } from "vite-plus/test";

import { rereadWhenFilesAppear } from "./reread.ts";

/** @hime5 content-modules.test.reread-watch.source */
const SOURCE = "C:/root/src/a.x";

/** @hime5 content-modules.test.reread-watch.looked-at */
const LOOKED_AT = {
  files: new Set(["C:/root/src/part.txt"]),
  directories: new Set(["C:/root/data"]),
  trees: new Set(["C:/root/tree"]),
};

const watcherFor = (
  onChange: (source: string) => void,
): Parameters<typeof rereadWhenFilesAppear>[0]["watcher"] => {
  const listeners = new Map<string, (path: string) => void>();
  return {
    on: (event: string, listener: (path: string) => void): void => {
      listeners.set(event, listener);
    },
    emit: (event: string, path: string): void => {
      if (event === "change") {
        onChange(path);
        return;
      }
      const listener = listeners.get(event);
      if (typeof listener === "function") {
        listener(path);
      }
    },
  };
};

const changesFor = Effect.fn(function* changesFor(
  event: string,
  path: string,
): Effect.fn.Return<readonly string[]> {
  const changed: string[] = [];
  const watcher = watcherFor((source) => {
    changed.push(source);
  });
  yield* rereadWhenFilesAppear({ watcher }, new Map([[SOURCE, LOOKED_AT]]), () => false);
  watcher.emit(event, path);
  return changed;
});

test("rereads a source when a watched file appears or vanishes through a Windows path", () =>
  Effect.runPromise(
    Effect.gen(function* files() {
      const added = yield* changesFor("add", String.raw`C:\root\src\part.txt`);
      const removed = yield* changesFor("unlink", String.raw`C:\root\src\part.txt`);

      expect([added, removed]).toStrictEqual([[SOURCE], [SOURCE]]);
    }),
  ));

test("rereads a source when a watched directory itself appears or vanishes", () =>
  Effect.runPromise(
    Effect.gen(function* directories() {
      const added = yield* changesFor("addDir", String.raw`C:\root\data`);
      const removed = yield* changesFor("unlinkDir", String.raw`C:\root\data`);
      const inside = yield* changesFor("add", String.raw`C:\root\data\new.txt`);

      expect([added, removed, inside]).toStrictEqual([[SOURCE], [SOURCE], [SOURCE]]);
    }),
  ));

test("rereads a source when a file appears directly under a watched root directory", () =>
  Effect.runPromise(
    Effect.gen(function* root() {
      const changed: string[] = [];
      const watcher = watcherFor((source) => {
        changed.push(source);
      });
      yield* rereadWhenFilesAppear(
        { watcher },
        new Map([
          [
            "C:/src/a.x",
            {
              files: new Set(),
              directories: new Set(["C:/"]),
              trees: new Set(),
            },
          ],
        ]),
        () => false,
      );
      watcher.emit("add", "C:/new.txt");

      expect(changed).toStrictEqual(["C:/src/a.x"]);
    }),
  ));

test("does not reread a source when a file appears below a watched directory", () =>
  Effect.runPromise(
    Effect.gen(function* deeper() {
      const changed: string[] = [];
      const watcher = watcherFor((source) => {
        changed.push(source);
      });
      yield* rereadWhenFilesAppear(
        { watcher },
        new Map([
          [
            "C:/src/a.x",
            {
              files: new Set(),
              directories: new Set(["C:/root/data"]),
              trees: new Set(),
            },
          ],
        ]),
        () => false,
      );
      watcher.emit("add", "C:/root/data/sub/deep.txt");

      expect(changed).toStrictEqual([]);
    }),
  ));

test("rereads a source when a file appears directly under the POSIX root directory", () =>
  Effect.runPromise(
    Effect.gen(function* posixRoot() {
      const changed: string[] = [];
      const watcher = watcherFor((source) => {
        changed.push(source);
      });
      yield* rereadWhenFilesAppear(
        { watcher },
        new Map([
          [
            "/src/a.x",
            {
              files: new Set(),
              directories: new Set(["/"]),
              trees: new Set(),
            },
          ],
        ]),
        () => false,
      );
      watcher.emit("add", "/new.txt");

      expect(changed).toStrictEqual(["/src/a.x"]);
    }),
  ));

test("rereads a source when a watched tree itself appears or vanishes", () =>
  Effect.runPromise(
    Effect.gen(function* trees() {
      const added = yield* changesFor("addDir", String.raw`C:\root\tree`);
      const removed = yield* changesFor("unlinkDir", String.raw`C:\root\tree`);
      const inside = yield* changesFor("add", String.raw`C:\root\tree\sub\x.txt`);

      expect([added, removed, inside]).toStrictEqual([[SOURCE], [SOURCE], [SOURCE]]);
    }),
  ));

test("does not reread a source when the written declaration changes", () =>
  Effect.runPromise(
    Effect.gen(function* written() {
      const changed: string[] = [];
      const watcher = watcherFor((source) => {
        changed.push(source);
      });
      yield* rereadWhenFilesAppear({ watcher }, new Map([[SOURCE, LOOKED_AT]]), (path) =>
        Str.endsWith(".d.kv.ts")(path),
      );
      watcher.emit("add", "C:/root/src/a.d.kv.ts");

      expect(changed).toStrictEqual([]);
    }),
  ));
