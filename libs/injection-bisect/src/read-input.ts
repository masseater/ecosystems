import { cacheRootEffect } from "@r_masseater/node-repo/cache";
import { Effect, FileSystem, Option } from "effect";
import type { PlatformError } from "effect/PlatformError";

import { PRODUCT_NAME } from "#/judge/index.ts";
import { readDocument, readersWith } from "#/read-document/index.ts";

/** @hime5 injection-bisect.read-input.text-encoder */
const encoder = new TextEncoder();

const bytesOf = (
  text: Option.Option<string>,
  file: Option.Option<string>,
): Effect.Effect<Uint8Array, PlatformError, FileSystem.FileSystem> =>
  Option.match(file, {
    onSome: (path) =>
      Effect.gen(function* read() {
        const fs = yield* FileSystem.FileSystem;
        return yield* fs.readFile(path);
      }),
    onNone: () => Effect.succeed(encoder.encode(Option.getOrElse(text, () => ""))),
  });

/** @hime5 injection-bisect.read-input.cache-directory */
const cacheDirectory = Effect.gen(function* cache() {
  const directory = yield* cacheRootEffect([PRODUCT_NAME]);
  const fs = yield* FileSystem.FileSystem;
  yield* fs.makeDirectory(directory, { recursive: true });
  return directory;
});

/** @internal */
export const readInput = Effect.fn(function* readInput({
  text,
  file,
  format,
}: Readonly<{
  text: Option.Option<string>;
  file: Option.Option<string>;
  format: string;
}>) {
  return yield* readDocument({
    bytes: yield* bytesOf(text, file),
    format,
    name: Option.getOrElse(file, () => ""),
    readers: readersWith({ worker: { cachePath: yield* cacheDirectory } }),
  });
});
