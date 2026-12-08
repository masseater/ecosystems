import { Effect, Array as Arr, pipe } from "effect";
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

export const recognizedText =
  ({ languages = DEFAULT_LANGUAGES, worker = {} }: OcrOptions) =>
  (images: readonly Uint8Array[]): Effect.Effect<string, ReadError> =>
    Effect.acquireUseRelease(
      Effect.tryPromise({ try: () => import("tesseract.js"), catch: readErrorOf }).pipe(
        Effect.flatMap(({ OEM, createWorker }) =>
          Effect.tryPromise({
            try: () => createWorker([...languages], OEM.LSTM_ONLY, worker),
            catch: readErrorOf,
          }),
        ),
      ),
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
