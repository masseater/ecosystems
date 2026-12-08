import { Effect, Array as Arr, String as Str, pipe } from "effect";
import { extractImages, extractText, getDocumentProxy } from "unpdf";

import type { Reader, ReadError } from "#/document/index.ts";
import { readErrorOf } from "#/document/index.ts";

import { ONE_AT_A_TIME, PAGE_BREAK, recognizedText } from "./ocr.ts";
import type { OcrOptions } from "./ocr.ts";

/**
 * Image count of a page with nothing to recognize.
 * @hime5 injection-bisect.pdf.no-images
 */
const NO_IMAGES = 0;

/**
 * Number of the first page, since PDF pages count from one.
 * @hime5 injection-bisect.pdf.first-page
 */
const FIRST_PAGE = 1;

/** Loaded PDF document proxy from unpdf. */
type Pdf = Awaited<ReturnType<typeof getDocumentProxy>>;

/** Recognizes the text of a page with no text layer from the images on it. */
const scannedText =
  (options: OcrOptions, pdf: Pdf) =>
  (page: number): Effect.Effect<string, ReadError> =>
    Effect.tryPromise({
      try: () => extractImages(pdf, page, { format: "png" }),
      catch: readErrorOf,
    }).pipe(
      Effect.flatMap((images) => {
        if (images.length === NO_IMAGES) {
          return Effect.succeed("");
        }
        return recognizedText(options)(
          pipe(
            images,
            Arr.map(({ data }) => data),
          ),
        );
      }),
    );

/** Reader that takes the text layer of each PDF page and falls back to OCR on scanned pages. */
export const pdfReaderOf = (options: OcrOptions): Reader => ({
  format: "pdf",
  extensions: [".pdf"],
  read: (bytes) =>
    Effect.gen(function* read() {
      const pdf = yield* Effect.tryPromise({
        try: () => getDocumentProxy(Uint8Array.from(bytes)),
        catch: readErrorOf,
      });
      const { text } = yield* Effect.tryPromise({
        try: () => extractText(pdf, { mergePages: false }),
        catch: readErrorOf,
      });
      const pages = yield* Effect.forEach(
        text,
        (page, index) => {
          if (Str.trim(page) === "") {
            return scannedText(options, pdf)(index + FIRST_PAGE);
          }
          return Effect.succeed(page);
        },
        ONE_AT_A_TIME,
      );
      return { text: pipe(pages, Arr.join(PAGE_BREAK)), format: "plain" };
    }),
});
