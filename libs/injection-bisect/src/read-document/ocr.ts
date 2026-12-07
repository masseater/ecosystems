import { Effect, Array as Arr, pipe } from "effect";
import type { WorkerOptions } from "tesseract.js";

import type { Reader, ReadError } from "#/document/index.ts";
import { readErrorOf } from "#/document/index.ts";

/** Settings for text recognition: languages to recognize and Tesseract worker options. */
export interface OcrOptions {
  readonly languages?: readonly string[];
  readonly worker?: Partial<WorkerOptions>;
}

/**
 * Recognition languages used when none are given, Japanese and English.
 * @hime5 injection-bisect.ocr.default-languages
 */
const DEFAULT_LANGUAGES = ["jpn", "eng"] as const;

/**
 * Separator between the texts of pages or images joined into one document.
 * @hime5 injection-bisect.ocr.page-break
 */
export const PAGE_BREAK = "\n\n";

/**
 * Runs recognition sequentially so one Tesseract worker handles images in turn.
 * @hime5 injection-bisect.ocr.one-at-a-time
 */
export const ONE_AT_A_TIME = { concurrency: 1 } as const;

/**
 * Recognizes text in images with a Tesseract worker that is started and terminated around the work.
 */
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

/** Reader that recognizes the text in an image file with OCR. */
export const imageReaderOf = (options: OcrOptions): Reader => ({
  format: "image",
  extensions: [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".tif", ".tiff"],
  read: (bytes) =>
    recognizedText(options)([bytes]).pipe(Effect.map((text) => ({ text, format: "plain" }))),
});
