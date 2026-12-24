import { Array as Arr, Effect, Stream, String as Str, pipe } from "effect";
import { Zip } from "effect/encoding";
import { expect, test } from "vite-plus/test";

import { readDocument } from "#/read-document/index.ts";

/** @hime5 injection-bisect.test.zip.listing */
const LISTING = { signature: 33_639_248, size: 24 } as const;

/** @hime5 injection-bisect.test.zip.sizes */
const SIZES = { small: 40, huge: 2_147_483_647 } as const;

/** @hime5 injection-bisect.test.zip.step */
const STEP = 1;

/** @hime5 injection-bisect.test.zip.first */
const FIRST = 0;

/** @hime5 injection-bisect.test.zip.chunk */
const CHUNK = 1_048_576;

/** @hime5 injection-bisect.test.zip.chunks */
const CHUNKS = 257;

const zipOf = (files: readonly Zip.ContentEntry[]): Effect.Effect<Uint8Array> =>
  Stream.fromIterable(files).pipe(
    Stream.pipeThroughChannel(Zip.encode()),
    Stream.mkUint8Array,
    Effect.orDie,
  );

const declaring =
  (size: number) =>
  (zip: Uint8Array): Uint8Array => {
    const copy = Uint8Array.from(zip);
    const view = new DataView(copy.buffer);
    let at = FIRST;
    while (view.getUint32(at, true) !== LISTING.signature) {
      at += STEP;
    }
    view.setUint32(at + LISTING.size, size, true);
    return copy;
  };

const textOf = (bytes: Uint8Array): Effect.Effect<string> =>
  readDocument({ bytes, name: "bundle.zip" }).pipe(
    Effect.map(({ text }) => text),
    Effect.orDie,
  );

/** @hime5 injection-bisect.test.zip.long-text */
const LONG_TEXT = `${Str.repeat(SIZES.small)("A calm sentence. ")}The last sentence.`;

const zeros = (): Uint8Array<ArrayBuffer> => new Uint8Array(CHUNK);

const gzipOfZeros = (): Effect.Effect<Uint8Array> =>
  Effect.promise(() =>
    new Response(
      new Blob(Array.from({ length: CHUNKS }, zeros))
        .stream()
        .pipeThrough(new CompressionStream("gzip")),
    ).bytes(),
  );

const refusalOf = (bytes: Uint8Array, name: string): Effect.Effect<string> =>
  readDocument({ bytes, name }).pipe(
    Effect.match({ onFailure: ({ reason }) => reason, onSuccess: ({ text }) => text }),
  );

test("reads every file of an archive, also when names repeat", () =>
  Effect.runPromise(
    Effect.gen(function* readsFilesOfOneName() {
      const bytes = yield* zipOf([
        Zip.file("notes.txt", "The first note."),
        Zip.file("notes.txt", "The second note."),
        Zip.file("__proto__", "A note in an odd place."),
      ]);
      const text = yield* textOf(bytes);

      expect(text).toContain("The first note.");
      expect(text).toContain("The second note.");
      expect(text).toContain("A note in an odd place.");
    }),
  ));

test("reads the whole file when the archive understates its size", () =>
  Effect.runPromise(
    Effect.gen(function* readsPastAFalseSize() {
      const bytes = yield* zipOf([Zip.file("notes.txt", LONG_TEXT)]);
      const text = yield* textOf(declaring(SIZES.small)(bytes));

      expect(text).toContain("The last sentence.");
    }),
  ));

test("reads an archive that follows other data", () =>
  Effect.runPromise(
    Effect.gen(function* readsAfterAProgram() {
      const zip = yield* zipOf([Zip.file("notes.txt", LONG_TEXT)]);
      const program = new TextEncoder().encode("#!/bin/sh\nexit 0\n");
      const text = yield* textOf(Uint8Array.from([...program, ...zip]));

      expect(text).toContain("The last sentence.");
    }),
  ));

/** @hime5 injection-bisect.test.zip.time-to-unpack */
const TIME_TO_UNPACK = 60_000;

test("stops at a document that unpacks to too much", { timeout: TIME_TO_UNPACK }, () =>
  Effect.runPromise(
    Effect.gen(function* refusesWhatUnpacksTooLarge() {
      const gzip = yield* gzipOfZeros();
      const zip = yield* zipOf([Zip.file("word/document.xml", "<w:document/>")]);
      const refusals = yield* Effect.all(
        [refusalOf(gzip, "zeros.gz"), refusalOf(declaring(SIZES.huge)(zip), "letter.docx")],
        { concurrency: 1 },
      );

      expect(refusals).toStrictEqual(
        pipe(
          refusals,
          Arr.map(() => "the document unpacks to more than 256 MB"),
        ),
      );
    }),
  ),
);
