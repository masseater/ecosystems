import { Effect, Array as Arr, String as Str, pipe } from "effect";
import type * as UnpdfModule from "unpdf";

import type { Reader, ReadError } from "#/document/index.ts";
import { readErrorOf } from "#/document/index.ts";

import { ONE_AT_A_TIME, PAGE_BREAK, recognizedText } from "./ocr.ts";
import type { OcrOptions } from "./ocr.ts";

/** @hime5 injection-bisect.pdf.no-images */
const NO_IMAGES = 0;

/** @hime5 injection-bisect.pdf.first-page */
const FIRST_PAGE = 1;

type Unpdf = typeof UnpdfModule;

type Pdf = Awaited<ReturnType<Unpdf["getDocumentProxy"]>>;

const scannedText =
  (options: OcrOptions, { extractImages }: Unpdf, pdf: Pdf) =>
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

export const pdfReaderOf = (options: OcrOptions): Reader => ({
  format: "pdf",
  extensions: [".pdf"],
  read: Effect.fn(function* read(bytes) {
    const unpdf = yield* Effect.tryPromise({ try: () => import("unpdf"), catch: readErrorOf });
    const { extractText, getDocumentProxy } = unpdf;
    return yield* Effect.acquireUseRelease(
      Effect.tryPromise({
        try: () => getDocumentProxy(Uint8Array.from(bytes)),
        catch: readErrorOf,
      }),
      (pdf) =>
        Effect.gen(function* readPdf() {
          const { text } = yield* Effect.tryPromise({
            try: () => extractText(pdf, { mergePages: false }),
            catch: readErrorOf,
          });
          const pages = yield* Effect.forEach(
            text,
            (page, index) => {
              if (Str.trim(page) === "") {
                return scannedText(options, unpdf, pdf)(index + FIRST_PAGE);
              }
              return Effect.succeed(page);
            },
            ONE_AT_A_TIME,
          );
          return { text: pipe(pages, Arr.join(PAGE_BREAK)), format: "plain" };
        }),
      (pdf) => Effect.promise(() => pdf.loadingTask.destroy()),
    );
  }),
});
