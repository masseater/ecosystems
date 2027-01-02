import { burn } from "@kenjiuno/msgreader/lib/Burner.js";
import { TypeEnum } from "@kenjiuno/msgreader/lib/Reader.js";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import { expect, test } from "vite-plus/test";

import type { Document, ReadError } from "#/document/index.ts";

import { readDocument } from "./index.ts";

/** @hime5 injection-bisect.test.truncated.start */
const START = 0;

/** @hime5 injection-bisect.test.truncated.little-endian */
const LITTLE_ENDIAN = true;

/** @hime5 injection-bisect.test.truncated.step */
const STEP = 1;

/** @hime5 injection-bisect.test.truncated.text-at */
const TEXT_AT = 512;

/** @hime5 injection-bisect.test.truncated.fc-clx */
const FC_CLX = 418;

/** @hime5 injection-bisect.test.truncated.lcb-clx */
const LCB_CLX = 422;

/** @hime5 injection-bisect.test.truncated.pcdt */
const PCDT = 2;

/** @hime5 injection-bisect.test.truncated.prc */
const PRC = 1;

/** @hime5 injection-bisect.test.truncated.no-properties */
const NO_PROPERTIES = 0;

/** @hime5 injection-bisect.test.truncated.huge */
const HUGE = 4_294_967_292;

/** @hime5 injection-bisect.test.truncated.atom-text-chars */
const ATOM_TEXT_CHARS = 4000;

/** @hime5 injection-bisect.test.truncated.atom-document */
const ATOM_DOCUMENT = 1000;

/** @hime5 injection-bisect.test.truncated.version-atom */
const VERSION_ATOM = 0;

/** @hime5 injection-bisect.test.truncated.version-container */
const VERSION_CONTAINER = 15;

/** @hime5 injection-bisect.test.truncated.short-length */
const SHORT_LENGTH = 5;

/** @hime5 injection-bisect.test.truncated.fill-byte */
const FILL_BYTE = 1;

/** @hime5 injection-bisect.test.truncated.trailing-length */
const TRAILING_LENGTH = 3;

/** @hime5 injection-bisect.test.truncated.fractional-bytes */
const FRACTIONAL_BYTES = 5;

/** @hime5 injection-bisect.test.truncated.past-end-bytes */
const PAST_END_BYTES = 1000;

/** @hime5 injection-bisect.test.truncated.table-bytes */
const TABLE_BYTES = 16;

/** @hime5 injection-bisect.test.truncated.piece-start */
const PIECE_START = 5;

/** @hime5 injection-bisect.test.truncated.piece-next */
const PIECE_NEXT = 3;

/** @hime5 injection-bisect.test.truncated.atom-declared-bytes */
const ATOM_DECLARED_BYTES = 100;

/** @hime5 injection-bisect.test.truncated.zero-pieces-bytes */
const ZERO_PIECES_BYTES = 4;

/** @hime5 injection-bisect.test.truncated.outside-length */
const OUTSIDE_LENGTH = 10;

/** @hime5 injection-bisect.test.truncated.compressed */
const COMPRESSED = 1_073_741_824;

/** @hime5 injection-bisect.test.truncated.short-document */
const SHORT_DOCUMENT = new Uint8Array(SHORT_LENGTH).fill(FILL_BYTE);

/** @hime5 injection-bisect.test.truncated.short-presentation */
const SHORT_PRESENTATION = new Uint8Array(SHORT_LENGTH).fill(FILL_BYTE);

/** @hime5 injection-bisect.test.truncated.trailing */
const TRAILING = new Uint8Array(TRAILING_LENGTH).fill(FILL_BYTE);

/** @hime5 injection-bisect.test.truncated.invalid-piece-table */
const INVALID_PIECE_TABLE = "invalid piece table";

/** @hime5 injection-bisect.test.truncated.invalid-presentation */
const INVALID_PRESENTATION = "invalid PowerPoint document";

const utf16Of = (text: string): Uint8Array =>
  new Uint8Array(
    Uint16Array.from(Str.split("")(text), (letter) =>
      Option.getOrElse(Str.codePointAt(START)(letter), () => START),
    ).buffer,
  );

const concat = (parts: readonly Uint8Array[]): Uint8Array =>
  Uint8Array.from(
    pipe(
      parts,
      Arr.flatMap((part) => [...part]),
    ),
  );

const u16 = (value: number): Uint8Array => {
  const view = new DataView(new ArrayBuffer(Uint16Array.BYTES_PER_ELEMENT));
  view.setUint16(START, value, LITTLE_ENDIAN);
  return new Uint8Array(view.buffer);
};

const u32 = (value: number): Uint8Array => {
  const view = new DataView(new ArrayBuffer(Uint32Array.BYTES_PER_ELEMENT));
  view.setUint32(START, value, LITTLE_ENDIAN);
  return new Uint8Array(view.buffer);
};

const compoundOf = (streams: Readonly<Record<string, Uint8Array>>): Uint8Array => {
  const entries = Rec.toEntries(streams);
  return burn([
    {
      name: "Root Entry",
      type: TypeEnum.ROOT,
      length: START,
      children: pipe(
        entries,
        Arr.map((_entry, index) => index + STEP),
      ),
    },
    ...pipe(
      entries,
      Arr.map(([name, data]) => ({
        name,
        type: TypeEnum.DOCUMENT,
        length: data.length,
        binaryProvider: (): Uint8Array => data,
      })),
    ),
  ]);
};

const pieceTableOf = (text: string): Uint8Array => {
  const plc = concat([
    u32(START),
    u32(text.length),
    u16(NO_PROPERTIES),
    u32(TEXT_AT),
    u16(NO_PROPERTIES),
  ]);
  return concat([Uint8Array.of(PCDT), u32(plc.length), plc]);
};

const docWith = (text: string, clx: Uint8Array): Uint8Array => {
  const fib = new DataView(new ArrayBuffer(TEXT_AT));
  fib.setUint32(FC_CLX, START, LITTLE_ENDIAN);
  fib.setUint32(LCB_CLX, clx.length, LITTLE_ENDIAN);
  return compoundOf({
    WordDocument: concat([new Uint8Array(fib.buffer), utf16Of(text)]),
    "0Table": clx,
  });
};

const docOf = (text: string): Uint8Array => docWith(text, pieceTableOf(text));

const singlePieceTable = (length: number, fc: number): Uint8Array => {
  const plc = concat([u32(START), u32(length), u16(NO_PROPERTIES), u32(fc), u16(NO_PROPERTIES)]);
  return concat([Uint8Array.of(PCDT), u32(plc.length), plc]);
};

const failureOf = (bytes: Uint8Array, name: string): Effect.Effect<ReadError, Document> =>
  readDocument({ bytes, name }).pipe(Effect.flip);

const atomOf = (version: number, type: number, data: Uint8Array): Uint8Array =>
  concat([u16(version), u16(type), u32(data.length), data]);

test("fails with ReadError when a Word document has no piece table", () =>
  Effect.runPromise(
    Effect.gen(function* noTable() {
      const failure = yield* failureOf(docWith("本文", Uint8Array.of(PRC)), "a.doc");

      expect(failure).toHaveProperty("_tag", "ReadError");
      expect(failure.reason).toBe(INVALID_PIECE_TABLE);
    }),
  ));

test("fails with ReadError when the piece count is not a whole number", () =>
  Effect.runPromise(
    Effect.gen(function* fractional() {
      const clx = concat([
        Uint8Array.of(PCDT),
        u32(FRACTIONAL_BYTES),
        new Uint8Array(FRACTIONAL_BYTES),
      ]);
      const failure = yield* failureOf(docWith("本文", clx), "a.doc");

      expect(failure).toHaveProperty("_tag", "ReadError");
      expect(failure.reason).toBe(INVALID_PIECE_TABLE);
    }),
  ));

test("fails with ReadError when the piece table runs past its end", () =>
  Effect.runPromise(
    Effect.gen(function* pastEnd() {
      const clx = concat([Uint8Array.of(PCDT), u32(PAST_END_BYTES), new Uint8Array(TABLE_BYTES)]);
      const failure = yield* failureOf(docWith("本文", clx), "a.doc");

      expect(failure).toHaveProperty("_tag", "ReadError");
      expect(failure.reason).toBe(INVALID_PIECE_TABLE);
    }),
  ));

test("fails with ReadError when the piece table has a negative count", () =>
  Effect.runPromise(
    Effect.gen(function* negativeCount() {
      const clx = concat([Uint8Array.of(PCDT), u32(START)]);
      const failure = yield* failureOf(docWith("本文", clx), "a.doc");

      expect(failure).toHaveProperty("_tag", "ReadError");
      expect(failure.reason).toBe(INVALID_PIECE_TABLE);
    }),
  ));

test("fails with ReadError promptly when the piece table claims a huge count", () =>
  Effect.runPromise(
    Effect.gen(function* hugeCount() {
      const clx = concat([Uint8Array.of(PCDT), u32(HUGE), new Uint8Array(TABLE_BYTES)]);
      const failure = yield* failureOf(docWith("本文", clx), "a.doc");

      expect(failure).toHaveProperty("_tag", "ReadError");
      expect(failure.reason).toBe(INVALID_PIECE_TABLE);
    }),
  ));

test("fails with ReadError when a piece has a negative length", () =>
  Effect.runPromise(
    Effect.gen(function* negativePiece() {
      const plc = concat([
        u32(PIECE_START),
        u32(PIECE_NEXT),
        u16(NO_PROPERTIES),
        u32(TEXT_AT),
        u16(NO_PROPERTIES),
      ]);
      const clx = concat([Uint8Array.of(PCDT), u32(plc.length), plc]);
      const failure = yield* failureOf(docWith("本文", clx), "a.doc");

      expect(failure).toHaveProperty("_tag", "ReadError");
      expect(failure.reason).toBe(INVALID_PIECE_TABLE);
    }),
  ));

test("fails with ReadError when the piece table has zero pieces", () =>
  Effect.runPromise(
    Effect.gen(function* zeroPieces() {
      const clx = concat([Uint8Array.of(PCDT), u32(ZERO_PIECES_BYTES), u32(START)]);
      const failure = yield* failureOf(docWith("本文", clx), "a.doc");

      expect(failure).toHaveProperty("_tag", "ReadError");
      expect(failure.reason).toBe(INVALID_PIECE_TABLE);
    }),
  ));

test("fails with ReadError when an uncompressed piece runs past the WordDocument stream", () =>
  Effect.runPromise(
    Effect.gen(function* outsideUncompressed() {
      const clx = singlePieceTable(OUTSIDE_LENGTH, TEXT_AT);
      const failure = yield* failureOf(docWith("本文", clx), "a.doc");

      expect(failure).toHaveProperty("_tag", "ReadError");
      expect(failure.reason).toBe(INVALID_PIECE_TABLE);
    }),
  ));

test("fails with ReadError when a compressed piece runs past the WordDocument stream", () =>
  Effect.runPromise(
    Effect.gen(function* outsideCompressed() {
      const clx = singlePieceTable(
        OUTSIDE_LENGTH,
        COMPRESSED + TEXT_AT * Uint16Array.BYTES_PER_ELEMENT,
      );
      const failure = yield* failureOf(docWith("本文", clx), "a.doc");

      expect(failure).toHaveProperty("_tag", "ReadError");
      expect(failure.reason).toBe(INVALID_PIECE_TABLE);
    }),
  ));

test("fails with ReadError when the WordDocument stream is too short", () =>
  Effect.runPromise(
    Effect.gen(function* shortWord() {
      const bytes = compoundOf({
        WordDocument: SHORT_DOCUMENT,
        "0Table": new Uint8Array(),
      });
      const failure = yield* failureOf(bytes, "a.doc");

      expect(failure).toHaveProperty("_tag", "ReadError");
      expect(failure.reason).toBe(INVALID_PIECE_TABLE);
    }),
  ));

test("reads a valid empty Word document as empty text", () =>
  Effect.runPromise(
    Effect.gen(function* emptyDoc() {
      const document = yield* readDocument({ bytes: docOf(""), name: "a.doc" });

      expect(document.text).toBe("");
    }),
  ));

test("reads a valid empty PowerPoint document as empty text", () =>
  Effect.runPromise(
    Effect.gen(function* emptyPpt() {
      const bytes = compoundOf({
        "PowerPoint Document": atomOf(VERSION_CONTAINER, ATOM_DOCUMENT, new Uint8Array()),
      });
      const document = yield* readDocument({ bytes, name: "a.ppt" });

      expect(document.text).toBe("");
    }),
  ));

test("reads a PowerPoint document stream that has only trailing bytes shorter than an atom header", () =>
  Effect.runPromise(
    Effect.gen(function* shortPpt() {
      const bytes = compoundOf({ "PowerPoint Document": SHORT_PRESENTATION });
      const document = yield* readDocument({ bytes, name: "a.ppt" });

      expect(document.text).toBe("");
    }),
  ));

test("fails with ReadError when a PowerPoint atom claims more bytes than remain", () =>
  Effect.runPromise(
    Effect.gen(function* longAtom() {
      const bytes = compoundOf({
        "PowerPoint Document": concat([
          u16(VERSION_ATOM),
          u16(ATOM_TEXT_CHARS),
          u32(ATOM_DECLARED_BYTES),
          utf16Of("あ"),
        ]),
      });
      const failure = yield* failureOf(bytes, "a.ppt");

      expect(failure).toHaveProperty("_tag", "ReadError");
      expect(failure.reason).toBe(INVALID_PRESENTATION);
    }),
  ));

test("fails with ReadError when a PowerPoint container claims more bytes than remain", () =>
  Effect.runPromise(
    Effect.gen(function* longContainer() {
      const child = atomOf(VERSION_ATOM, ATOM_TEXT_CHARS, utf16Of("あ"));
      const bytes = compoundOf({
        "PowerPoint Document": concat([
          u16(VERSION_CONTAINER),
          u16(ATOM_DOCUMENT),
          u32(ATOM_DECLARED_BYTES),
          child,
        ]),
      });
      const failure = yield* failureOf(bytes, "a.ppt");

      expect(failure).toHaveProperty("_tag", "ReadError");
      expect(failure.reason).toBe(INVALID_PRESENTATION);
    }),
  ));

test("reads a PowerPoint document with trailing bytes shorter than an atom header", () =>
  Effect.runPromise(
    Effect.gen(function* trailingPpt() {
      const atom = atomOf(VERSION_ATOM, ATOM_TEXT_CHARS, utf16Of("あ"));
      const bytes = compoundOf({ "PowerPoint Document": concat([atom, TRAILING]) });
      const document = yield* readDocument({ bytes, name: "a.ppt" });

      expect(document.text).toBe("あ");
    }),
  ));
