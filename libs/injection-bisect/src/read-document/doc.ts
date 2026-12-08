import { Array as Arr, Effect, Option, Order, String as Str, pipe } from "effect";

import type { Reader } from "#/document/index.ts";

import { hasFlag, hasStream, streamOf, utf16le, viewOf } from "./cfb.ts";

/** @hime5 injection-bisect.doc.word-document-stream Name of the compound file stream that holds the text and file information block of a Word 97-2003 document. */
const WORD_DOCUMENT = "WordDocument";

/** @hime5 injection-bisect.doc.fib-offsets Byte offsets in the file information block of the flags word and of the location and size of the piece table. */
const FIB = { flags: 10, fcClx: 418, lcbClx: 422 } as const;

/** @hime5 injection-bisect.doc.table-1-flag Flag bit telling that the piece table lives in the 1Table stream instead of 0Table. */
const TABLE_1 = 512;

const usesTable1 = hasFlag(TABLE_1);

/** @hime5 injection-bisect.doc.prc-marker Marker byte of a property modifier block that precedes the piece table in the CLX. */
const PRC = 1;

/** @hime5 injection-bisect.doc.pcdt-marker Marker byte that starts the piece table in the CLX. */
const PCDT = 2;

/** @hime5 injection-bisect.doc.compressed-flag Bit of a piece's file offset telling that its text is stored as single-byte Windows-1252 rather than UTF-16. */
const COMPRESSED = 1_073_741_824;

const isCompressed = hasFlag(COMPRESSED);

/** @hime5 injection-bisect.doc.none Zero, used as the starting position and as an absent index or skip. */
const NONE = 0;

/** @hime5 injection-bisect.doc.byte Size in bytes of a one-byte field of the binary format, also used as a step of one. */
const BYTE = 1;

/** @hime5 injection-bisect.doc.short Size in bytes of a 16-bit field or of a UTF-16 code unit. */
const SHORT = 2;

/** @hime5 injection-bisect.doc.long Size in bytes of a 32-bit field such as a character position. */
const LONG = 4;

/** @hime5 injection-bisect.doc.piece-size Size in bytes of one piece descriptor in the piece table. */
const PIECE = 8;

/** @hime5 injection-bisect.doc.piece-fc Offset within a piece descriptor of the file position of its text. */
const PIECE_FC = 2;

/** @hime5 injection-bisect.doc.little-endian Byte order of every number in the Word binary format. */
const LITTLE_ENDIAN = true;

/** @hime5 injection-bisect.doc.field-marks Control characters that open a field, separate its instruction from its result, and close it. */
const FIELD = { begin: "\u0013", separator: "\u0014", end: "\u0015" } as const;

/** @hime5 injection-bisect.doc.cell-end Character that ends a table cell, turned into a tab in the extracted text. */
const CELL_END = "\u0007";

/** @hime5 injection-bisect.doc.last-control Highest code point of the C0 control characters, which are dropped from the text. */
const LAST_CONTROL = 31;

/** @hime5 injection-bisect.doc.kept-controls Control characters kept in the extracted text because they shape its layout. */
const KEPT_CONTROLS = new Set(["\t", "\n"]);

/** @hime5 injection-bisect.doc.windows-1252 Decoder for pieces whose text is stored one byte per character. */
const windows1252 = new TextDecoder("windows-1252");

interface Piece {
  readonly length: number;
  readonly fc: number;
}

const tableName = (word: DataView): string => {
  if (usesTable1(word.getUint16(FIB.flags, LITTLE_ENDIAN))) {
    return "1Table";
  }
  return "0Table";
};

const prcEnd = (clx: DataView, position: number): number => {
  const data = position + BYTE + SHORT;
  if (data > clx.byteLength) {
    return clx.byteLength;
  }
  const length = clx.getInt16(position + BYTE, LITTLE_ENDIAN);
  if (length < NONE) {
    return clx.byteLength;
  }
  return data + length;
};

const pcdtStart = (clx: DataView): number => {
  let position = NONE;
  while (position < clx.byteLength && clx.getUint8(position) === PRC) {
    position = prcEnd(clx, position);
  }
  return position;
};

const pieceAt =
  (clx: DataView, { plc, count }: { readonly plc: number; readonly count: number }) =>
  (index: number): Piece => {
    const cp = clx.getUint32(plc + index * LONG, LITTLE_ENDIAN);
    const next = clx.getUint32(plc + (index + BYTE) * LONG, LITTLE_ENDIAN);
    const descriptor = plc + (count + BYTE) * LONG + index * PIECE;
    return { length: next - cp, fc: clx.getUint32(descriptor + PIECE_FC, LITTLE_ENDIAN) };
  };

const piecesOf = (clx: DataView): readonly Piece[] => {
  const start = pcdtStart(clx);
  if (start >= clx.byteLength || clx.getUint8(start) !== PCDT) {
    return [];
  }
  const count = (clx.getUint32(start + BYTE, LITTLE_ENDIAN) - LONG) / (LONG + PIECE);
  const piece = pieceAt(clx, { plc: start + BYTE + LONG, count });
  return Array.from({ length: count }, (_piece, index) => piece(index));
};

const pieceText =
  (word: Uint8Array) =>
  ({ length, fc }: Piece): string => {
    if (!isCompressed(fc)) {
      return utf16le.decode(word.subarray(fc, fc + length * SHORT));
    }
    const start = (fc % COMPRESSED) / SHORT;
    return windows1252.decode(word.subarray(start, start + length));
  };

const afterInstruction = (field: string): string => {
  const stops = pipe(
    [
      { at: Str.indexOf(FIELD.separator)(field), skip: FIELD.separator.length },
      { at: Str.indexOf(FIELD.end)(field), skip: NONE },
    ],
    Arr.map(({ at, skip }) => at.pipe(Option.map((index) => index + skip))),
    Arr.getSomes,
  );
  const first = Arr.head(Arr.sort(stops, Order.Number));
  return Str.slice(Option.getOrElse(first, () => NONE))(field);
};

const withoutFieldCodes = (text: string): string => {
  const [first, ...fields] = Str.split(FIELD.begin)(text);
  return pipe(
    [
      first,
      ...pipe(
        fields,
        Arr.map((field) => afterInstruction(field)),
      ),
    ],
    Arr.join(""),
  );
};

const isShown = (letter: string): boolean =>
  KEPT_CONTROLS.has(letter) ||
  Option.getOrElse(Str.codePointAt(NONE)(letter), () => NONE) > LAST_CONTROL;

const cleaned = (text: string): string => {
  const normalized = pipe(
    withoutFieldCodes(text),
    Str.replaceAll(CELL_END, "\t"),
    Str.replaceAll(/[\r\v\f]/gu, "\n"),
  );
  return pipe(
    Array.from(normalized, (letter) => letter),
    Arr.filter((letter) => isShown(letter)),
    Arr.join(""),
    Str.trim,
  );
};

const textOf = (word: Uint8Array, table: Uint8Array): string => {
  const fib = viewOf(word);
  const fcClx = fib.getUint32(FIB.fcClx, LITTLE_ENDIAN);
  const clx = viewOf(table.subarray(fcClx, fcClx + fib.getUint32(FIB.lcbClx, LITTLE_ENDIAN)));
  return cleaned(
    pipe(
      piecesOf(clx),
      Arr.map((piece) => pieceText(word)(piece)),
      Arr.join(""),
    ),
  );
};

/** @hime5 injection-bisect.doc.reader Reader of legacy Word .doc and .dot files from their WordDocument stream. */
export const docReader: Reader = {
  format: "doc",
  extensions: [".doc", ".dot"],
  accepts: hasStream((name) => name === WORD_DOCUMENT),
  read: (bytes) =>
    Effect.gen(function* doc() {
      const stream = streamOf(bytes);
      const word = yield* stream(WORD_DOCUMENT);
      const table = yield* stream(tableName(viewOf(word)));
      return { text: textOf(word, table), format: "plain" };
    }),
};
