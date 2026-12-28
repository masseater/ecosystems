import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";

import { read } from "./read.ts";

layer(nodeServices)("reading a format", (it) => {
  it.effect("the files that the format looked at come back, without the source itself", () =>
    Effect.gen(function* everyLook() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped();
      const [source, part, missing, listed, parts] = [
        path.join(root, "a.my"),
        path.join(root, "part.txt"),
        path.join(root, "missing.txt"),
        path.join(root, "listed.txt"),
        path.join(root, "parts"),
      ];
      yield* fs.writeFileString(part, "part");
      const { reading, lookedAt } = yield* read(
        {
          name: "my",
          extension: ".my",
          unreadable: "",
          read: () =>
            Effect.gen(function* readParts() {
              const recorded = yield* FileSystem.FileSystem;
              const code = yield* recorded.readFileString(part);
              const isThere = yield* recorded.exists(missing);
              yield* recorded.exists(source);
              yield* recorded.stat(listed).pipe(Effect.option);
              yield* recorded.readDirectory(root);
              yield* recorded.readDirectory(parts, { recursive: true }).pipe(Effect.option);
              return { code: `${code} ${String(isThere)}`, declaration: [] };
            }).pipe(Effect.orDie),
        },
        { path: source, content: "" },
      );

      expect(reading).toMatchObject({ code: "part false" });
      expect(lookedAt).toStrictEqual({
        files: new Set([part, missing, listed]),
        directories: new Set([root]),
        trees: new Set([parts]),
      });
    }).pipe(Effect.scoped),
  );
});
