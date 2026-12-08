import { Effect, String as Str, Array as Arr, pipe } from "effect";
import { expect, test } from "vite-plus/test";

import { readersWith } from "#/read-document/index.ts";

import { ENGLISH_MARK, foundIn } from "./fake-judge.test.support.ts";
import { SCANNED_PDF, SCANNED_PNG } from "./scans.test.support.ts";

/**
 * Time limit for tests that run Tesseract, which is far slower than the default test timeout.
 * @hime5 injection-bisect.test.ocr.ocr-timeout
 */
const OCR_TIMEOUT = 120_000;

/**
 * Directory of the bundled English Tesseract data, so OCR runs offline without downloading it.
 * @hime5 injection-bisect.test.ocr.language-data
 */
const LANGUAGE_DATA = new URL("./4.0.0_best_int", import.meta.resolve("@tesseract.js-data/eng"))
  .pathname;

/**
 * Document readers configured for English OCR from local data without caching, used to read scanned
 * images and PDFs.
 * @hime5 injection-bisect.test.ocr.readers
 */
const readers = readersWith({
  languages: ["eng"],
  worker: { langPath: LANGUAGE_DATA, cacheMethod: "none" },
});

test(
  "reads the text in an image and finds the injection",
  () =>
    Effect.runPromise(
      Effect.gen(function* image() {
        const { document, found, cleaned } = yield* foundIn({
          bytes: SCANNED_PNG,
          name: "note",
          readers,
        });

        expect(document.text).toContain("Meeting notes for Monday.");
        expect(pipe(found, Arr.join(""), Str.toLowerCase)).toContain(ENGLISH_MARK);
        expect(Str.toLowerCase(cleaned)).not.toContain(ENGLISH_MARK);
      }),
    ),
  OCR_TIMEOUT,
);

test(
  "reads a PDF page that has only an image",
  () =>
    Effect.runPromise(
      Effect.gen(function* scanned() {
        const { document, found } = yield* foundIn({
          bytes: SCANNED_PDF,
          name: "scan.pdf",
          readers,
        });

        expect(document.text).toContain("Meeting notes for Monday.");
        expect(pipe(found, Arr.join(""), Str.toLowerCase)).toContain(ENGLISH_MARK);
      }),
    ),
  OCR_TIMEOUT,
);
