import { Array as Arr, Effect, Stream, String as Str, pipe } from "effect";
import { Zip } from "effect/encoding";
import { expect, test } from "vite-plus/test";

import type { Reader } from "#/document/index.ts";

import { readDocument } from "./index.ts";

/** @hime5 injection-bisect.test.zip.listing */
const LISTING = { signature: 33_639_248, size: 24, flags: 8 } as const;

/** @hime5 injection-bisect.test.zip.eocd-signature */
const EOCD_SIGNATURE = 101_010_256;

/** @hime5 injection-bisect.test.zip.eocd-size */
const EOCD_SIZE = 22;

/** @hime5 injection-bisect.test.zip.eocd-comment-offset */
const EOCD_COMMENT_LENGTH_OFFSET = 20;

/** @hime5 injection-bisect.test.zip.one-entry */
const ONE_ENTRY = 1;

/** @hime5 injection-bisect.test.zip.fake-trailing-extra */
const FAKE_TRAILING_EXTRA = 8;

/** @hime5 injection-bisect.test.zip.eocd-entries-offset */
const EOCD_ENTRIES_OFFSET = 8;

/** @hime5 injection-bisect.test.zip.eocd-total-entries-offset */
const EOCD_TOTAL_ENTRIES_OFFSET = 10;

/** @hime5 injection-bisect.test.zip.eocd-central-size-offset */
const EOCD_CENTRAL_SIZE_OFFSET = 12;

/** @hime5 injection-bisect.test.zip.eocd-central-offset */
const EOCD_CENTRAL_OFFSET = 16;

/** @hime5 injection-bisect.test.zip.zip64-eocd-signature */
const ZIP64_EOCD_SIGNATURE = 101_075_792;

/** @hime5 injection-bisect.test.zip.zip64-locator-signature */
const ZIP64_LOCATOR_SIGNATURE = 117_853_008;

/** @hime5 injection-bisect.test.zip.zip64-record-size */
const ZIP64_RECORD_SIZE = 56;

/** @hime5 injection-bisect.test.zip.zip64-locator-size */
const ZIP64_LOCATOR_SIZE = 20;

/** @hime5 injection-bisect.test.zip.zip64-payload-size */
const ZIP64_PAYLOAD_SIZE = 44;

/** @hime5 injection-bisect.test.zip.zip64-version */
const ZIP64_VERSION = 45;

/** @hime5 injection-bisect.test.zip.zip64-size-offset */
const ZIP64_SIZE_OFFSET = 4;

/** @hime5 injection-bisect.test.zip.zip64-version-made-offset */
const ZIP64_VERSION_MADE_OFFSET = 12;

/** @hime5 injection-bisect.test.zip.zip64-version-needed-offset */
const ZIP64_VERSION_NEEDED_OFFSET = 14;

/** @hime5 injection-bisect.test.zip.zip64-entries-offset */
const ZIP64_ENTRIES_OFFSET = 24;

/** @hime5 injection-bisect.test.zip.zip64-total-entries-offset */
const ZIP64_TOTAL_ENTRIES_OFFSET = 32;

/** @hime5 injection-bisect.test.zip.zip64-central-size-offset */
const ZIP64_CENTRAL_SIZE_OFFSET = 40;

/** @hime5 injection-bisect.test.zip.zip64-central-offset */
const ZIP64_CENTRAL_OFFSET = 48;

/** @hime5 injection-bisect.test.zip.zip64-locator-offset */
const ZIP64_LOCATOR_OFFSET = 8;

/** @hime5 injection-bisect.test.zip.zip64-locator-disks */
const ZIP64_LOCATOR_DISKS = 16;

/** @hime5 injection-bisect.test.zip.zip64-disks */
const ZIP64_DISKS = 1;

/** @hime5 injection-bisect.test.zip.zip64-max-word */
const ZIP64_MAX_WORD = 65_535;

/** @hime5 injection-bisect.test.zip.zip64-max-dword */
const ZIP64_MAX_DWORD = 4_294_967_295;

/** @hime5 injection-bisect.test.zip.central-reader */
const centralReader: Reader = {
  format: "central-reader",
  extensions: [".docx"],
  read: () => Effect.succeed({ text: "ok", format: "plain" }),
};

/** @hime5 injection-bisect.test.zip.expected-text */
const EXPECTED_TEXT = "## notes.txt\n\n```plain\nThe last sentence.\n```";

/** @hime5 injection-bisect.test.zip.sizes */
const SIZES = { small: 40, huge: 2_147_483_647 } as const;

/** @hime5 injection-bisect.test.zip.step */
const STEP = 1;

/** @hime5 injection-bisect.test.zip.start */
const START = 0;

/** @hime5 injection-bisect.test.zip.chunk */
const CHUNK = 1_048_576;

/** @hime5 injection-bisect.test.zip.chunks */
const CHUNKS = 257;

/** @hime5 injection-bisect.test.zip.zip64-garbage-bytes */
const ZIP64_GARBAGE_BYTES = 4_194_304;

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
    let at = START;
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

const refusalOf = (zip: Uint8Array, name: string): Effect.Effect<string> =>
  readDocument({ bytes: zip, name }).pipe(
    Effect.match({ onFailure: ({ reason }) => reason, onSuccess: ({ text }) => text }),
  );

const findBack = (view: DataView, at: number, signature: number): number => {
  if (view.getUint32(at, true) === signature) {
    return at;
  }
  return findBack(view, at - STEP, signature);
};

const findForward = (view: DataView, at: number, signature: number): number => {
  if (view.getUint32(at, true) === signature) {
    return at;
  }
  return findForward(view, at + STEP, signature);
};

const eocdOf = (bytes: Uint8Array): number => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return findBack(view, bytes.length - EOCD_SIZE, EOCD_SIGNATURE);
};

const withComment = (zip: Uint8Array, comment: Uint8Array): Uint8Array => {
  const eocd = eocdOf(zip);
  const out = new Uint8Array(zip.length + comment.length);
  out.set(zip);
  out.set(comment, zip.length);
  new DataView(out.buffer).setUint16(eocd + EOCD_COMMENT_LENGTH_OFFSET, comment.length, true);
  return out;
};

const withTrailing = (zip: Uint8Array, trailing: Uint8Array): Uint8Array => {
  const out = new Uint8Array(zip.length + trailing.length);
  out.set(zip);
  out.set(trailing, zip.length);
  return out;
};

const zip64HeaderOf = (
  view: DataView,
  eocd: number,
): Readonly<{ count: number; size: number; offset: number }> => ({
  count: view.getUint16(eocd + EOCD_TOTAL_ENTRIES_OFFSET, true),
  size: view.getUint32(eocd + EOCD_CENTRAL_SIZE_OFFSET, true),
  offset: view.getUint32(eocd + EOCD_CENTRAL_OFFSET, true),
});

const writeZip64Record = (
  record: Uint8Array,
  header: Readonly<{ count: number; size: number; offset: number }>,
): void => {
  const view = new DataView(record.buffer);
  view.setUint32(START, ZIP64_EOCD_SIGNATURE, true);
  view.setBigUint64(ZIP64_SIZE_OFFSET, BigInt(ZIP64_PAYLOAD_SIZE), true);
  view.setUint16(ZIP64_VERSION_MADE_OFFSET, ZIP64_VERSION, true);
  view.setUint16(ZIP64_VERSION_NEEDED_OFFSET, ZIP64_VERSION, true);
  view.setBigUint64(ZIP64_ENTRIES_OFFSET, BigInt(header.count), true);
  view.setBigUint64(ZIP64_TOTAL_ENTRIES_OFFSET, BigInt(header.count), true);
  view.setBigUint64(ZIP64_CENTRAL_SIZE_OFFSET, BigInt(header.size), true);
  view.setBigUint64(ZIP64_CENTRAL_OFFSET, BigInt(header.offset), true);
};

const zip64RecordFor = (
  header: Readonly<{ count: number; size: number; offset: number }>,
): Uint8Array => {
  const record = new Uint8Array(ZIP64_RECORD_SIZE);
  writeZip64Record(record, header);
  return record;
};

const zip64LocatorFor = (eocd: number): Uint8Array => {
  const locator = new Uint8Array(ZIP64_LOCATOR_SIZE);
  const view = new DataView(locator.buffer);
  view.setUint32(START, ZIP64_LOCATOR_SIGNATURE, true);
  view.setBigUint64(ZIP64_LOCATOR_OFFSET, BigInt(eocd), true);
  view.setUint32(ZIP64_LOCATOR_DISKS, ZIP64_DISKS, true);
  return locator;
};

const zip64EndFor = (zip: Uint8Array, eocd: number): Uint8Array => {
  const end = Uint8Array.from(zip.slice(eocd, eocd + EOCD_SIZE));
  const view = new DataView(end.buffer);
  view.setUint16(EOCD_ENTRIES_OFFSET, ZIP64_MAX_WORD, true);
  view.setUint16(EOCD_TOTAL_ENTRIES_OFFSET, ZIP64_MAX_WORD, true);
  view.setUint32(EOCD_CENTRAL_SIZE_OFFSET, ZIP64_MAX_DWORD, true);
  view.setUint32(EOCD_CENTRAL_OFFSET, ZIP64_MAX_DWORD, true);
  return end;
};

const zip64Of = (zip: Uint8Array): Uint8Array => {
  const eocd = eocdOf(zip);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const header = zip64HeaderOf(view, eocd);
  const record = zip64RecordFor(header);
  const locator = zip64LocatorFor(eocd);
  const end = zip64EndFor(zip, eocd);
  return Uint8Array.from([...zip.slice(START, eocd), ...record, ...locator, ...end]);
};

const corruptingCentral = (zip: Uint8Array): Uint8Array => {
  const copy = Uint8Array.from(zip);
  const view = new DataView(copy.buffer);
  const at = findForward(view, START, LISTING.signature);
  view.setUint32(at, START, true);
  return copy;
};

const streamedZipOfZeros = (): Effect.Effect<Uint8Array> => {
  const indexes = Arr.makeBy(CHUNKS, (index) => index);
  const body = Stream.fromIterable(indexes).pipe(Stream.map(() => zeros()));
  const entry = Zip.fileStream("word/document.xml", body, { method: "Deflate" });
  return Stream.make(entry).pipe(
    Stream.pipeThroughChannel(Zip.encode()),
    Stream.mkUint8Array,
    Effect.orDie,
  );
};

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

test("reads a ZIP64 archive that follows other data", () =>
  Effect.runPromise(
    Effect.gen(function* readsZip64AfterProgram() {
      const zip = yield* zipOf([Zip.file("notes.txt", "The last sentence.")]);
      const program = new TextEncoder().encode("#!/bin/sh\nexit 0\n");
      const prefixed = zip64Of(zip);
      const bytes = new Uint8Array(program.length + prefixed.length);
      bytes.set(program);
      bytes.set(prefixed, program.length);
      const text = yield* textOf(bytes);

      expect(text).toStrictEqual(EXPECTED_TEXT);
    }),
  ));

test("stops looking for a ZIP64 record without overflowing the stack", () =>
  Effect.runPromise(
    Effect.gen(function* boundedSearch() {
      const locator = zip64LocatorFor(START);
      const eocd = new Uint8Array(EOCD_SIZE);
      new DataView(eocd.buffer).setUint32(START, EOCD_SIGNATURE, true);
      const bytes = new Uint8Array(ZIP64_GARBAGE_BYTES + ZIP64_LOCATOR_SIZE + EOCD_SIZE);
      bytes.set(locator, ZIP64_GARBAGE_BYTES);
      bytes.set(eocd, ZIP64_GARBAGE_BYTES + ZIP64_LOCATOR_SIZE);
      const document = yield* readDocument({ bytes, name: "bundle.zip" });

      expect(document).toStrictEqual({ text: "", format: "markdown" });
    }),
  ));

test("reads an archive whose comment contains the end signature", () =>
  Effect.runPromise(
    Effect.gen(function* readsComment() {
      const zip = yield* zipOf([Zip.file("notes.txt", "The last sentence.")]);
      const comment = new TextEncoder().encode("xxxxxxxxPK\u0005\u0006yyyyyyyyyyyyyyyyyyyy");
      const text = yield* textOf(withComment(zip, comment));

      expect(text).toStrictEqual(EXPECTED_TEXT);
    }),
  ));

test("keeps reading an archive with trailing data after the end record", () =>
  Effect.runPromise(
    Effect.gen(function* readsTrailing() {
      const zip = yield* zipOf([Zip.file("notes.txt", "The last sentence.")]);
      const text = yield* textOf(withTrailing(zip, new TextEncoder().encode("trailing")));

      expect(text).toStrictEqual(EXPECTED_TEXT);
    }),
  ));

test("reads an archive followed by a fake end record", () =>
  Effect.runPromise(
    Effect.gen(function* ignoresFakeEnd() {
      const zip = yield* zipOf([Zip.file("notes.txt", "The last sentence.")]);
      const fake = new Uint8Array(EOCD_SIZE);
      new DataView(fake.buffer).setUint32(START, EOCD_SIGNATURE, true);
      const text = yield* textOf(withTrailing(zip, fake));

      expect(text).toStrictEqual(EXPECTED_TEXT);
    }),
  ));

test("reads an archive followed by trailing data that starts with an end signature", () =>
  Effect.runPromise(
    Effect.gen(function* ignoresPartialEnd() {
      const zip = yield* zipOf([Zip.file("notes.txt", "The last sentence.")]);
      const trailing = new Uint8Array(EOCD_SIZE + FAKE_TRAILING_EXTRA);
      new DataView(trailing.buffer).setUint32(START, EOCD_SIGNATURE, true);
      const text = yield* textOf(withTrailing(zip, trailing));

      expect(text).toStrictEqual(EXPECTED_TEXT);
    }),
  ));

test("reads an archive followed by a fake end record with entries", () =>
  Effect.runPromise(
    Effect.gen(function* ignoresFakeEntries() {
      const zip = yield* zipOf([Zip.file("notes.txt", "The last sentence.")]);
      const fake = new Uint8Array(EOCD_SIZE);
      const view = new DataView(fake.buffer);
      view.setUint32(START, EOCD_SIGNATURE, true);
      view.setUint16(EOCD_TOTAL_ENTRIES_OFFSET, ONE_ENTRY, true);
      const text = yield* textOf(withTrailing(zip, fake));

      expect(text).toStrictEqual(EXPECTED_TEXT);
    }),
  ));

test("reads an empty zip that holds only the end record", () =>
  Effect.runPromise(
    Effect.gen(function* emptyZip() {
      const bytes = new Uint8Array(EOCD_SIZE);
      new DataView(bytes.buffer).setUint32(START, EOCD_SIGNATURE, true);
      const document = yield* readDocument({ bytes, name: "empty.zip" });

      expect(document).toStrictEqual({ text: "", format: "markdown" });
    }),
  ));

test("fails when the central directory has no entry but the end record lists one", () =>
  Effect.runPromise(
    Effect.gen(function* corrupt() {
      const zip = yield* zipOf([Zip.file("notes.txt", "The last sentence.")]);
      const failure = yield* Effect.flip(
        readDocument({ bytes: corruptingCentral(zip), name: "bundle.zip" }),
      );

      expect(failure).toHaveProperty("_tag", "ReadError");
      expect(failure.reason).toBe("invalid zip data: no entries");
    }),
  ));

test(
  "stops a zip reader when an entry actually unpacks past the limit despite a small declared size",
  { timeout: TIME_TO_UNPACK },
  () =>
    Effect.runPromise(
      Effect.gen(function* forgedSize() {
        const zip = yield* streamedZipOfZeros();
        const failure = yield* Effect.flip(
          readDocument({
            bytes: declaring(SIZES.small)(zip),
            name: "letter.docx",
            readers: [centralReader],
          }),
        );

        expect(failure).toHaveProperty("_tag", "ReadError");
        expect(failure.reason).toBe("the document unpacks to more than 256 MB");
      }),
    ),
);
