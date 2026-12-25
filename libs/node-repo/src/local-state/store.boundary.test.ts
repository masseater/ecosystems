import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { SqlClient } from "effect/sql";

import { localStore } from "./store.ts";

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

layer(nodeServices)("a store that cannot be used", (it) => {
  it.effect("fails with the file that it cannot open", () =>
    Effect.gen(function* unopened() {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      yield* fs.makeDirectory(`${root}/state.db`);
      const failure = yield* localStore({ in: root, name: "state" }).pipe(Layer.build, Effect.flip);

      expect(failure).toMatchObject({
        message: `the store ${root}/state.db cannot be used: unable to open database file`,
        reason: { _tag: "ConnectionError", operation: "connect" },
      });
    }).pipe(Effect.scoped),
  );

  it.effect("fails with the directory that it cannot create", () =>
    Effect.gen(function* blocked() {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      yield* fs.writeFileString(`${root}/file`, "");
      const failure = yield* localStore({ in: `${root}/file`, name: "state" }).pipe(
        Layer.build,
        Effect.flip,
      );

      expect(failure.message).toBe(
        `the store ${root}/file/state.db cannot be used: AlreadyExists: FileSystem.makeDirectory (${root}/file)`,
      );
    }).pipe(Effect.scoped),
  );
});
