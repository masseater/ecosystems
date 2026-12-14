import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { describe, expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import { KeyValueStore } from "effect/persistence";

import { withSqliteStore } from "./sqlite-store.ts";

/** @hime5 node-repo.test.sqlite-store.empty */
const EMPTY = 0;

const fileIn = Effect.fn("fileIn")(function* fileIn(...segments: readonly string[]) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fs.makeTempDirectoryScoped();
  return path.join(directory, ...segments);
});

layer(nodeServices)("sqliteStore", (it) => {
  describe("withSqliteStore", () => {
    it.effect("keeps a value for a later connection to the same file", () =>
      Effect.gen(function* keepsValue() {
        const file = yield* fileIn("state.db");
        yield* KeyValueStore.KeyValueStore.pipe(
          Effect.flatMap((store) => store.set("key", "value")),
          withSqliteStore({ file }),
        );
        const read = yield* KeyValueStore.KeyValueStore.pipe(
          Effect.flatMap((store) => store.get("key")),
          withSqliteStore({ file }),
        );

        expect(read).toBe("value");
      }).pipe(Effect.scoped),
    );

    it.effect("creates the directory that holds the file", () =>
      Effect.gen(function* createsDirectory() {
        const file = yield* fileIn("nested", "state.db");
        const size = yield* KeyValueStore.KeyValueStore.pipe(
          Effect.flatMap((store) => store.size),
          withSqliteStore({ file }),
        );

        expect(size).toBe(EMPTY);
      }).pipe(Effect.scoped),
    );
  });
});
