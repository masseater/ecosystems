import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Layer, Order, Path, String as Str } from "effect";
import { KeyValueStore } from "effect/persistence";
import { SqlClient } from "effect/sql";

import { localDirectory } from "./directory.ts";
import { localStore } from "./store.ts";

/** @hime5 node-repo.test.local-state.store.longest-file-name */
const LONGEST_FILE_NAME = 200;

/** @hime5 node-repo.test.local-state.store.long-stem-repeats */
const LONG_STEM_REPEATS = 88;

/** @hime5 node-repo.test.local-state.store.long-name */
const LONG_NAME = Str.repeat(LONGEST_FILE_NAME)("ab");

layer(nodeServices)("localStore", (it) => {
  it.effect("keeps a value for a later process that names the same place", () =>
    Effect.gen(function* keepsValue() {
      const fs = yield* FileSystem.FileSystem;
      const place = { in: `${yield* fs.makeTempDirectoryScoped()}/nested`, name: "state" };
      yield* KeyValueStore.KeyValueStore.pipe(
        Effect.flatMap((store) => store.set("key", "value")),
        Effect.provide([localStore(place)]),
      );
      const read = yield* KeyValueStore.KeyValueStore.pipe(
        Effect.flatMap((store) => store.get("key")),
        Effect.provide([localStore(place)]),
      );

      expect(read).toBe("value");
    }).pipe(Effect.scoped),
  );

  it.effect("runs statements against the same file", () =>
    Effect.gen(function* runsStatements() {
      const fs = yield* FileSystem.FileSystem;
      const place = { in: yield* fs.makeTempDirectoryScoped(), name: "state" };
      const rows = yield* Effect.gen(function* select() {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`CREATE TABLE seen (name TEXT)`;
        yield* sql`INSERT INTO seen (name) VALUES ('a')`;
        return yield* sql`SELECT name FROM seen`.values;
      }).pipe(Effect.provide([localStore(place)]));

      expect(rows).toStrictEqual([["a"]]);
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("localStore file names", (it) => {
  it.effect("keeps the files of stores at their old names", () =>
    Effect.gen(function* names() {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      yield* Effect.forEach(
        ["state", "models/foo", "state.db", LONG_NAME],
        (name) =>
          KeyValueStore.KeyValueStore.pipe(
            Effect.flatMap((store) => store.set("key", "value")),
            Effect.provide([localStore({ in: root, name })]),
          ),
        { concurrency: 1, discard: true },
      );
      const files = yield* fs.readDirectory(root);

      expect(Arr.sort(files, Order.String)).toStrictEqual([
        `b${Str.repeat(LONG_STEM_REPEATS)("ab")}-f012db3fde6a.db`,
        "models-foo-a785da8ef796.db",
        "state.db",
        "state.db.db",
      ]);
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("localStore and localDirectory", (it) => {
  it.effect("keeps a store named state apart from a directory named state.db", () =>
    Effect.gen(function* separated() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped();
      const directory = yield* localDirectory({
        in: root,
        name: "state.db",
        fill: () => Effect.void,
      });
      yield* KeyValueStore.KeyValueStore.pipe(
        Effect.flatMap((store) => store.set("key", "value")),
        Effect.provide([localStore({ in: root, name: "state" })]),
      );
      const stored = yield* KeyValueStore.KeyValueStore.pipe(
        Effect.flatMap((store) => store.get("key")),
        Effect.provide([localStore({ in: root, name: "state" })]),
      );
      const ordinaryStore = yield* fs.exists(path.join(root, "state.db"));

      expect({
        directory,
        stored,
        ordinaryStore,
      }).toStrictEqual({
        directory: path.join(root, "state-5a2f813f019b.db"),
        stored: "value",
        ordinaryStore: true,
      });
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("a store that cannot be used", (it) => {
  it.effect("fails with the file that it cannot open", () =>
    Effect.gen(function* unopened() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped();
      yield* fs.makeDirectory(path.join(root, "state.db"));
      const failure = yield* localStore({ in: root, name: "state" }).pipe(Layer.build, Effect.flip);

      expect(failure).toMatchObject({
        message: `the store ${path.join(root, "state.db")} cannot be used: unable to open database file`,
        reason: { _tag: "ConnectionError", operation: "connect" },
      });
    }).pipe(Effect.scoped),
  );

  it.effect("fails with the directory that it cannot create", () =>
    Effect.gen(function* blocked() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped();
      const file = path.join(root, "file");
      yield* fs.writeFileString(file, "");
      const failure = yield* localStore({ in: file, name: "state" }).pipe(Layer.build, Effect.flip);

      expect(failure.message).toBe(
        `the store ${path.join(file, "state.db")} cannot be used: AlreadyExists: FileSystem.makeDirectory (${file})`,
      );
    }).pipe(Effect.scoped),
  );
});
