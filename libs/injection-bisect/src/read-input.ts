import { localDirectory } from "@r_masseater/node-repo/local-state";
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
  const cachePath = yield* localDirectory({ owner: PRODUCT_NAME, name: "tesseract" });
  return yield* readDocument({
    bytes: yield* bytesOf(text, file),
    format,
    name: Option.getOrElse(file, () => ""),
    readers: readersWith({ worker: { cachePath } }),
  });
});
