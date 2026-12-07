import { Array as Arr, Effect, Option, Order, String as Str, pipe } from "effect";

import type { Reader } from "#/document/index.ts";

import { hasFlag, hasStream, streamOf, utf16le, viewOf } from "./cfb.ts";

/**
 * Name of the compound file stream that holds the text and file information block of a Word 97-2003
 * document.
 * @hime5 injection-bisect.doc.word-document-stream
 */
const WORD_DOCUMENT = "WordDocument";

/**
 * Byte offsets in the file information block of the flags word and of the location and size of the
 * piece table.
 * @hime5 injection-bisect.doc.fib-offsets
 */
const FIB = { flags: 10, fcClx: 418, lcbClx: 422 } as const;

/**
 * Flag bit telling that the piece table lives in the 1Table stream instead of 0Table.
 * @hime5 injection-bisect.doc.table-1-flag
 */
const TABLE_1 = 512;

/** Tells from the flags word whether the document keeps its tables in the 1Table stream. */
const usesTable1 = hasFlag(TABLE_1);

/**
 * Marker byte of a property modifier block that precedes the piece table in the CLX.
 * @hime5 injection-bisect.doc.prc-marker
 */
const PRC = 1;

/**
 * Marker byte that starts the piece table in the CLX.
 * @hime5 injection-bisect.doc.pcdt-marker
 */
const PCDT = 2;

/**
 * Bit of a piece's file offset telling that its text is stored as single-byte Windows-1252 rather
 * than UTF-16.
 * @hime5 injection-bisect.doc.compressed-flag
 */
const COMPRESSED = 1_073_741_824;

/** Tells from a piece's file offset whether its text is stored one byte per character. */
const isCompressed = hasFlag(COMPRESSED);

/**
 * Zero, used as the starting position and as an absent index or skip.
 * @hime5 injection-bisect.doc.none
 */
const NONE = 0;

/**
 * Size in bytes of a one-byte field of the binary format, also used as a step of one.
 * @hime5 injection-bisect.doc.byte
 */
const BYTE = 1;

/**
 * Size in bytes of a 16-bit field or of a UTF-16 code unit.
 * @hime5 injection-bisect.doc.short
 */
const SHORT = 2;

/**
 * Size in bytes of a 32-bit field such as a character position.
 * @hime5 injection-bisect.doc.long
 */
const LONG = 4;

/**
 * Size in bytes of one piece descriptor in the piece table.
 * @hime5 injection-bisect.doc.piece-size
 */
const PIECE = 8;

/**
 * Offset within a piece descriptor of the file position of its text.
 * @hime5 injection-bisect.doc.piece-fc
 */
const PIECE_FC = 2;

/**
 * Byte order of every number in the Word binary format.
 * @hime5 injection-bisect.doc.little-endian
 */
const LITTLE_ENDIAN = true;

/**
 * Control characters that open a field, separate its instruction from its result, and close it.
 * @hime5 injection-bisect.doc.field-marks
 */
const FIELD = { begin: "\u0013", separator: "\u0014", end: "\u0015" } as const;

/**
 * Character that ends a table cell, turned into a tab in the extracted text.
 * @hime5 injection-bisect.doc.cell-end
 */
const CELL_END = "\u0007";

/**
 * Highest code point of the C0 control characters, which are dropped from the text.
 * @hime5 injection-bisect.doc.last-control
 */
const LAST_CONTROL = 31;

/**
 * Control characters kept in the extracted text because they shape its layout.
 * @hime5 injection-bisect.doc.kept-controls
 */
const KEPT_CONTROLS = new Set(["\t", "\n"]);

/**
 * Decoder for pieces whose text is stored one byte per character.
 * @hime5 injection-bisect.doc.windows-1252
 */
const windows1252 = new TextDecoder("windows-1252");

/**
 * Run of document text given by its character count and its position in the WordDocument stream.
 */
interface Piece {
  readonly length: number;
  readonly fc: number;
}

/**
 * Name of the stream that holds the piece table, chosen by the flag in the file information block.
 */
const tableName = (word: DataView): string => {
  if (usesTable1(word.getUint16(FIB.flags, LITTLE_ENDIAN))) {
    return "1Table";
  }
  return "0Table";
};

/**
 * Position just past one property modifier block in the CLX, or the end when the block is cut
 * short.
 */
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

/** Position of the piece table in the CLX, after any property modifier blocks. */
const pcdtStart = (clx: DataView): number => {
  let position = NONE;
  while (position < clx.byteLength && clx.getUint8(position) === PRC) {
    position = prcEnd(clx, position);
  }
  return position;
};

/**
 * Reads one piece's length and text position from the character positions and descriptors of the
 * piece table.
 */
const pieceAt =
  (clx: DataView, { plc, count }: { readonly plc: number; readonly count: number }) =>
  (index: number): Piece => {
    const cp = clx.getUint32(plc + index * LONG, LITTLE_ENDIAN);
    const next = clx.getUint32(plc + (index + BYTE) * LONG, LITTLE_ENDIAN);
    const descriptor = plc + (count + BYTE) * LONG + index * PIECE;
    return { length: next - cp, fc: clx.getUint32(descriptor + PIECE_FC, LITTLE_ENDIAN) };
  };

/** Every text piece in the CLX, or none when no piece table is found. */
const piecesOf = (clx: DataView): readonly Piece[] => {
  const start = pcdtStart(clx);
  if (start >= clx.byteLength || clx.getUint8(start) !== PCDT) {
    return [];
  }
  const count = (clx.getUint32(start + BYTE, LITTLE_ENDIAN) - LONG) / (LONG + PIECE);
  const piece = pieceAt(clx, { plc: start + BYTE + LONG, count });
  return Array.from({ length: count }, (_piece, index) => piece(index));
};

/**
 * Decodes one piece from the WordDocument stream as UTF-16 or as Windows-1252, depending on its
 * compression bit.
 */
const pieceText =
  (word: Uint8Array) =>
  ({ length, fc }: Piece): string => {
    if (!isCompressed(fc)) {
      return utf16le.decode(word.subarray(fc, fc + length * SHORT));
    }
    const start = (fc % COMPRESSED) / SHORT;
    return windows1252.decode(word.subarray(start, start + length));
  };

/** Drops a field's instruction, keeping only the result shown in the document. */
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

/** Removes field instructions from the text so only what a reader of the document sees is kept. */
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

/** Tells whether a character is visible text or a layout control worth keeping. */
const isShown = (letter: string): boolean =>
  KEPT_CONTROLS.has(letter) ||
  Option.getOrElse(Str.codePointAt(NONE)(letter), () => NONE) > LAST_CONTROL;

/**
 * Turns raw document text into plain text, with field codes removed, cells as tabs, breaks as
 * newlines and stray controls dropped.
 */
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

/** Extracts the plain text of a Word document by following its piece table. */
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

/**
 * Reader of legacy Word .doc and .dot files from their WordDocument stream.
 * @hime5 injection-bisect.doc.reader
 */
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
