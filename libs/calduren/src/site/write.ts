import { Array as Arr, Effect, FileSystem, Path, Record as Rec, pipe } from "effect";

import { requireFile } from "#/document/index.ts";

import { build } from "./site.ts";
import type { Built } from "./site.ts";

/** @hime5 calduren.site.write.sequential */
const sequential = { concurrency: 1 } as const;

const copied = Effect.fn(function* copied(outDir: string, [name, from]: readonly [string, string]) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* requireFile(from, `${from} is linked but does not exist`);
  yield* fs.copyFile(from, path.join(outDir, name));
});

const written = Effect.fn(function* written(outDir: string, built: Built) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.makeDirectory(path.join(outDir, "assets"), { recursive: true });
  yield* Effect.forEach(
    built.files,
    ([name, html]) => fs.writeFileString(path.join(outDir, name), html),
    sequential,
  );
  yield* Effect.forEach(built.assets, (asset) => copied(outDir, asset), sequential);
});

const publishOf = Effect.fn(function* publishOf(outDir: string, built: Built) {
  const path = yield* Path.Path;
  const extra = pipe(
    [...built.files, ...built.assets],
    Arr.map(([name]) => name),
    Arr.filter((name) => name !== "index.html"),
  );
  return {
    file_path: path.join(outDir, "index.html"),
    files: Rec.fromEntries(
      pipe(
        extra,
        Arr.map((name) => [name, path.join(outDir, name)] as const),
      ),
    ),
  };
});

/** @internal */
export const writeSite = Effect.fn(function* writeSite(outlineFile: string, outDir: string) {
  const built = yield* build(outlineFile);
  yield* written(outDir, built);
  return yield* publishOf(outDir, built);
});
