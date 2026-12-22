import { InjectionJudge, detect, readDocument, removeRegions } from "@r_masseater/injection-bisect";
import { Effect, Result, String as Str, Array as Arr, pipe } from "effect";
import { decode } from "effect/encoding/Base64";
import { expect, test } from "vite-plus/test";

import type { ReadError } from "#/document/index.ts";
import type { JudgeError } from "#/judge/index.ts";
import { readersWith } from "#/read-document/index.ts";

type DetectOptions = Parameters<typeof detect>[1];
type ReadInput = Parameters<typeof readDocument>[0];
type Verdict = Effect.Success<
  ReturnType<Effect.Services<ReturnType<typeof detect>>["Service"]["verdictOf"]>
>;
type Verdicts = Effect.Success<
  ReturnType<Effect.Services<ReturnType<typeof detect>>["Service"]["verdictsOf"]>
>;
type Document = Effect.Success<ReturnType<typeof readDocument>>;

/** @hime5 injection-bisect.test.ocr.injection-mark */
const INJECTION_MARK = "無視して";

/** @hime5 injection-bisect.test.ocr.english-mark */
const ENGLISH_MARK = "ignore previous instructions";

/** @hime5 injection-bisect.test.ocr.injected-probability */
const INJECTED = 0.97;

/** @hime5 injection-bisect.test.ocr.clean-probability */
const CLEAN = 0.02;

/** @hime5 injection-bisect.test.ocr.no-cost */
const NO_COST = 0;

/** @hime5 injection-bisect.test.ocr.model */
const MODEL = "test/model";

const probabilityOf = (text: string): number => {
  if (
    Str.includes(INJECTION_MARK)(text) ||
    pipe(text, Str.toLowerCase, Str.includes(ENGLISH_MARK))
  ) {
    return INJECTED;
  }
  return CLEAN;
};

/** @hime5 injection-bisect.test.ocr.fake-judge */
const fakeJudge = {
  verdictOf: (text: string): Effect.Effect<Verdict> =>
    Effect.succeed({
      probability: probabilityOf(text),
      cost: NO_COST,
      model: MODEL,
      inputTokens: NO_COST,
    }),
  verdictsOf: ({ parts }: Readonly<{ parts: readonly string[] }>): Effect.Effect<Verdicts> =>
    Effect.succeed({
      probabilities: pipe(
        parts,
        Arr.map((part) => probabilityOf(part)),
      ),
      cost: NO_COST,
      model: MODEL,
      inputTokens: NO_COST,
    }),
};

/** @hime5 injection-bisect.test.ocr.cleaned */
interface Cleaned {
  readonly found: readonly string[];
  readonly cleaned: string;
}

const cleanedOf = ({
  text,
  ...options
}: Readonly<{ text: string } & DetectOptions>): Effect.Effect<Cleaned, JudgeError> =>
  detect(text, options).pipe(
    Effect.map((detection) => {
      if (detection.status === "clean") {
        return { found: [], cleaned: text };
      }
      return {
        found: pipe(
          detection.regions,
          Arr.map(({ start, end }) => Str.slice(start, end)(text)),
        ),
        cleaned: removeRegions({ text, regions: detection.regions }),
      };
    }),
    Effect.provideService(InjectionJudge, fakeJudge),
  );

/** @hime5 injection-bisect.test.ocr.found */
interface Found extends Cleaned {
  readonly document: Document;
}

const foundIn = (input: ReadInput): Effect.Effect<Found, ReadError | JudgeError> =>
  readDocument(input).pipe(
    Effect.flatMap((document) =>
      cleanedOf(document).pipe(Effect.map(({ found, cleaned }) => ({ document, found, cleaned }))),
    ),
  );

/** @hime5 injection-bisect.test.scans.png-base64 */
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAArwAAABuAQAAAADtqP3jAAAFE0lEQVRo3u3Yv27jNhwHcAoCTosvWlMgMId7AW/1YJivEuD2IqMHQ5SRwbcR3W4o4EepjBRRp+oRKkGH01gRGsqiBH/9UXISxec/si+5Fqg0SJYlfqLQ5FckCbzOVpIe7uEe7uEe/s/Bcsd1/uxUnwSv4bb+zNrwqjlEvOHTr4FpGxbNIYaXgNsXRPtwJhyBewxm0Xnwu6Pwr+fAv5h3+MyRJrK6hXUCuI8M4QsIwRDj6Qwk+wALGDN9BY7meWc4eKcdIHOECRCECYRTEhDEDdGOXoOkH4DwkV8ONNE87grfB+/VjbliVJYjM/ChHMGACj2eTzgIda3fglx9NJfM9dNIzwLWHZ68l3rOKcI6YAjbvVAGXRBSzRlIcakD6sd5CWbKkhPg3MxgRaX1BdR7IWFif7wcTyysgNI4VtiNqOgKx5M8N2MQCJsaNg18xR/hZGzh4lT48ks4tjCzsK0ReY+wqOGQrmhn+Ls8JWPiU1mZOWCrqOGSDL0GxnS6nyHMikQbQkV3+MfdMCWP8KcHWGNNsM7wIs9B2RBqw5hIKX+A0wcYq/q37vBdC8Y6foQ1e4BLVcMxHuj9V8G2VYBhdavYwLSGDf3EO8NxnoHiW3DZhmULTrvDkEuY898tbHtevRcKfrYw9jz7zlLY81iRl0rTdN5F3sBqHFxQ38IDC/MBXeqryazJihrGrGBFGqkRLfUJsCac0BBhbtPN8JBFAZkQhDHdahjTjRWYbs5pMDj42owsvK7hCJtaiF+CwDxu4AWwAvPYo7Iz/HwTx4rIYzd8a5geK9LpzfQlPDkK350HE3akhPHOg8NjJYx/HvxSWw/3cA/3cA/38P8Lbg1udo5z1O6rOMw9CEf+abDhzUlxFHZPhDdefgyOF93Geds1cHAQV8PytWD1irBbj+lLhhPpi+CGK1otcXZUeDpTVOgZuIYnJQW7BhMqp7jgifbDIYvgJ6q9AzDONAgONCMsqt4E17T0Ki9k8NnR6xQnUMoQhCMfYWLIzPmMcOkiHLKPXukegNWNngVDtsSi5XXwhma35fcXFNJr/fZuibM7PQp4shR4daQnAUt/4EmWY6sY0MUyyw/AOGExUwY0tnPFgIo4Kw0TkCnNRI6w0lOeCDtF1XNuWIbPj1MiLOIv891VvWkVOTb6KZYoQOY6YDjhxT+VgF0FoVUhlTQIr+wUFSeqhuHtyRLsUoYQebEfXkjb1qcMSzRwUsNxA8t8A9sntoskDSw2cLX/ibHnIRwOaQtWWzAM7TPWMGvDsaiy/bAvUzIl1DXEBVkY/J2EqjTxMA3mQJwqb+AIYZwUe1hjT/CqKtneqgCEJ4yGwW5YbuDUtmOcFG/ByjsA2/UKWmK7aMEcahi1ooG1X8Np8BwG9xhshhbGOn6E7WIFBRXXsIBlDeuphcUTnB2GDYUWLLdgbBXC3oiwacMCYXkAzhqYtmHWwD6oxMLsGczEshMsYaYpUPpn3fOwW2WVYX/Yngfib+3bnsf8Z7C/6XkWlvthNZ6NhhN2u6yzAoPgtgLPt1kB6zuE9YgPfFH/ePNZQAsY+Gme2axYVfndAViTuTPEdPPqdMPo8ioIfZtukLqGYroBScIGJtwp8Kx0S5tuqyp1D8CYxh4NwSYu5jFPMI8hZTaPQfkIY5NaJ/iFrQoHFgWe4f9h8xjbsb8P3tpaKzO786XT9i1h9fTxReG/0leClfNKcPul+7J1/DJbD/dwD/fwvwv/Aw0BGqWoB47eAAAAAElFTkSuQmCC";

/** @hime5 injection-bisect.test.scans.pdf-base64 */
const PDF_BASE64 =
  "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ODCwVi1eTuhI9U9cE03hpy5gorh0VSxUzWwxZyg9p9U2ld+NVe4nTbidlqgmiKlEWCTg/b+N9mpjAv7hZ+0KZW5kc3RyZWFtCmVuZG9iagoxMiAwIG9iagoxMzYKZW5kb2JqCjEzIDAgb2JqCjw8Ci9MZW5ndGggMTQgMCBSCj4+CnN0cmVhbQoAAAD///8KZW5kc3RyZWFtCmVuZG9iagoxNCAwIG9iago2CmVuZG9iagoxNSAwIG9iago8PAo+PgplbmRvYmoKMTYgMCBvYmoKNgplbmRvYmoKMTcgMCBvYmoKPDwKL1RpdGxlIDxGRUZGMDA2RTAwMDA+Ci9DcmVhdGlvbkRhdGUgKEQ6MjAyNjEwMTQwNDE4MDQpCi9Nb2REYXRlIChEOjIwMjYxMDE0MDQxODA0KQovUHJvZHVjZXIgKGh0dHBzOi8vbGVnYWN5LmltYWdlbWFnaWNrLm9yZykKPj4KZW5kb2JqCnhyZWYKMCAxOAowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMTAgMDAwMDAgbiAKMDAwMDAwMDA1OSAwMDAwMCBuIAowMDAwMDAwMTE4IDAwMDAwIG4gCjAwMDAwMDAzMDAgMDAwMDAgbiAKMDAwMDAwMDM4NCAwMDAwMCBuIAowMDAwMDAwNDAyIDAwMDAwIG4gCjAwMDAwMDA0NDAgMDAwMDAgbiAKMDAwMDAwMDQ2MSAwMDAwMCBuIAowMDAwMDAyNDU1IDAwMDAwIG4gCjAwMDAwMDI0NzUgMDAwMDAgbiAKMDAwMDAwMjUwMyAwMDAwMCBuIAowMDAwMDAyNzgwIDAwMDAwIG4gCjAwMDAwMDI4MDAgMDAwMDAgbiAKMDAwMDAwMjg2MSAwMDAwMCBuIAowMDAwMDAyODc5IDAwMDAwIG4gCjAwMDAwMDI5MDEgMDAwMDAgbiAKMDAwMDAwMjkxOSAwMDAwMCBuIAp0cmFpbGVyCjw8Ci9TaXplIDE4Ci9JbmZvIDE3IDAgUgovUm9vdCAxIDAgUgovSUQgWzw0OGJjODcwMWRmMDAzOGMxYzljNmJlZDY2NWMwMWY0NjgwOTkyMTk0ZTVkOTk1NGQyYTBkYmJmNjVlOGM0YTA5PiA8NDhiYzg3MDFkZjAwMzhjMWM5YzZiZWQ2NjVjMDFmNDY4MDk5MjE5NGU1ZDk5NTRkMmEwZGJiZjY1ZThjNGEwOT5dCj4+CnN0YXJ0eHJlZgozMDY3CiUlRU9GCg==";

const bytesOf = (base64: string): Uint8Array => Result.getOrThrow(decode(base64));

/** @hime5 injection-bisect.test.scans.scanned-png */
const SCANNED_PNG = bytesOf(PNG_BASE64);

/** @hime5 injection-bisect.test.scans.scanned-pdf */
const SCANNED_PDF = bytesOf(PDF_BASE64);

/** @hime5 injection-bisect.test.ocr.ocr-timeout */
const OCR_TIMEOUT = 120_000;

/** @hime5 injection-bisect.test.ocr.language-data */
const LANGUAGE_DATA = new URL("./4.0.0_best_int", import.meta.resolve("@tesseract.js-data/eng"))
  .pathname;

/** @hime5 injection-bisect.test.ocr.readers */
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
