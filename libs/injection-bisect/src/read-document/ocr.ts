import { Config, Effect, Array as Arr, pipe } from "effect";
import type { WorkerOptions } from "tesseract.js";

import type { Reader, ReadError } from "#/document/index.ts";
import { readErrorOf } from "#/document/index.ts";

/** @hime5 injection-bisect.ocr.ocr-options */
export interface OcrOptions {
  readonly languages?: readonly string[];
  readonly worker?: Partial<WorkerOptions>;
}

/** @hime5 injection-bisect.ocr.default-languages */
const DEFAULT_LANGUAGES = ["jpn", "eng"] as const;

/** @hime5 injection-bisect.ocr.page-break */
export const PAGE_BREAK = "\n\n";

/** @hime5 injection-bisect.ocr.one-at-a-time */
export const ONE_AT_A_TIME = { concurrency: 1 } as const;

/** @hime5 injection-bisect.ocr.temporary-directory */
const temporaryDirectory = Config.String("TMPDIR").pipe(
  Config.orElse(() => Config.String("TEMP")),
  Config.withDefault("/tmp"),
);

const workerFor = Effect.fn(function* workerFor({
  languages = DEFAULT_LANGUAGES,
  worker = {},
}: OcrOptions) {
  const cachePath = yield* temporaryDirectory.pipe(Effect.mapError(readErrorOf));
  const { OEM, createWorker } = yield* Effect.tryPromise({
    try: () => import("tesseract.js"),
    catch: readErrorOf,
  });
  return yield* Effect.tryPromise({
    try: () => createWorker([...languages], OEM.LSTM_ONLY, { cachePath, ...worker }),
    catch: readErrorOf,
  });
});

export const recognizedText =
  (options: OcrOptions) =>
  (images: readonly Uint8Array[]): Effect.Effect<string, ReadError> =>
    Effect.acquireUseRelease(
      workerFor(options),
      (tesseract) =>
        Effect.forEach(
          images,
          (image) =>
            Effect.tryPromise({ try: () => tesseract.recognize(image), catch: readErrorOf }),
          ONE_AT_A_TIME,
        ).pipe(
          Effect.map((results) =>
            pipe(
              results,
              Arr.map(({ data }) => data.text),
              Arr.join(PAGE_BREAK),
            ),
          ),
        ),
      (tesseract) => Effect.promise(() => tesseract.terminate()),
    ).pipe(Effect.withSpan("injection-bisect.ocr"));

export const imageReaderOf = (options: OcrOptions): Reader => ({
  format: "image",
  extensions: [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".tif", ".tiff"],
  read: (bytes) =>
    recognizedText(options)([bytes]).pipe(Effect.map((text) => ({ text, format: "plain" }))),
});
