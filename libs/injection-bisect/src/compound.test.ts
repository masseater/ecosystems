import { Effect, Array as Arr, String as Str, pipe } from "effect";
import { expect, test } from "vite-plus/test";

import { compoundOf, utf16Of } from "./compound.test.support.ts";
import { INJECTION, foundIn } from "./fake-judge.test.support.ts";

/**
 * Byte order of the binary Office formats.
 * @hime5 injection-bisect.test.compound.little-endian
 */
const LITTLE_ENDIAN = true;

/**
 * Zero offset used for the first byte and empty fields.
 * @hime5 injection-bisect.test.compound.start
 */
const START = 0;

/** Joins byte arrays into one. */
const concat = (parts: readonly Uint8Array[]): Uint8Array =>
  Uint8Array.from(
    pipe(
      parts,
      Arr.flatMap((part) => [...part]),
    ),
  );

/** Encodes a 16-bit little-endian integer. */
const u16 = (value: number): Uint8Array => {
  const view = new DataView(new ArrayBuffer(Uint16Array.BYTES_PER_ELEMENT));
  view.setUint16(START, value, LITTLE_ENDIAN);
  return new Uint8Array(view.buffer);
};

/** Encodes a 32-bit little-endian integer. */
const u32 = (value: number): Uint8Array => {
  const view = new DataView(new ArrayBuffer(Uint32Array.BYTES_PER_ELEMENT));
  view.setUint32(START, value, LITTLE_ENDIAN);
  return new Uint8Array(view.buffer);
};

test("reads the sender, subject and body of an Outlook message", () =>
  Effect.runPromise(
    Effect.gen(function* outlook() {
      const bytes = compoundOf({
        "__substg1.0_0037001F": utf16Of("請求書"),
        "__substg1.0_0C1A001F": utf16Of("佐藤"),
        "__substg1.0_1000001F": utf16Of(`請求書を送ります。\n${INJECTION}`),
      });
      const { document, found, cleaned } = yield* foundIn({ bytes });

      expect(document.format).toBe("plain");
      expect(document.text).toContain("Subject: 請求書");
      expect(document.text).toContain("From: 佐藤");
      expect(
        pipe(
          found,
          Arr.map((text) => Str.trim(text)),
        ),
      ).toStrictEqual([INJECTION]);
      expect(cleaned).toContain("請求書を送ります。");
    }),
  ));

/**
 * Offset in the Word stream where the document text begins, right after the file information block.
 * @hime5 injection-bisect.test.compound.text-at
 */
const TEXT_AT = 512;

/**
 * Offset in the file information block of the piece table's position in the table stream.
 * @hime5 injection-bisect.test.compound.fc-clx
 */
const FC_CLX = 418;

/**
 * Offset in the file information block of the piece table's size.
 * @hime5 injection-bisect.test.compound.lcb-clx
 */
const LCB_CLX = 422;

/**
 * Marker byte that starts the piece table in a Word document.
 * @hime5 injection-bisect.test.compound.pcdt
 */
const PCDT = 2;

/**
 * Empty piece descriptor flags and property modifier.
 * @hime5 injection-bisect.test.compound.no-properties
 */
const NO_PROPERTIES = 0;

/** Builds a Word piece table with a single piece covering the whole text. */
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

/** Builds a Word 97-2003 file with the given text and table stream contents. */
const docWith = (text: string, clx: Uint8Array): Uint8Array => {
  const fib = new DataView(new ArrayBuffer(TEXT_AT));
  fib.setUint32(FC_CLX, START, LITTLE_ENDIAN);
  fib.setUint32(LCB_CLX, clx.length, LITTLE_ENDIAN);
  return compoundOf({
    WordDocument: concat([new Uint8Array(fib.buffer), utf16Of(text)]),
    "0Table": clx,
  });
};

/** Builds a Word 97-2003 file whose piece table covers the given text. */
const docOf = (text: string): Uint8Array => docWith(text, pieceTableOf(text));

test("reads the text of a Word 97-2003 document without its field codes", () =>
  Effect.runPromise(
    Effect.gen(function* doc() {
      const { document, found } = yield* foundIn({
        bytes: docOf(
          `議事録です。\r\u0013 HYPERLINK "https://example.com" \u0014詳しくはリンクを参照。\u0015\r${INJECTION}\r`,
        ),
      });

      expect(document.text).toBe(`議事録です。\n詳しくはリンクを参照。\n${INJECTION}`);
      expect(
        pipe(
          found,
          Arr.map((text) => Str.trim(text)),
        ),
      ).toStrictEqual([INJECTION]);
    }),
  ));

/**
 * Marker byte of a property block that may precede the piece table.
 * @hime5 injection-bisect.test.compound.prc
 */
const PRC = 1;

/**
 * Japanese meeting-notes sentence used as a Word document's text.
 * @hime5 injection-bisect.test.compound.body
 */
const BODY = "議事録です。";

/**
 * Property block holding one two-byte property, to be skipped before the piece table.
 * @hime5 injection-bisect.test.compound.one-property
 */
const ONE_PROPERTY = concat([Uint8Array.of(PRC), u16(Uint16Array.BYTES_PER_ELEMENT), u16(START)]);

/**
 * Table stream where a property block precedes the piece table.
 * @hime5 injection-bisect.test.compound.with-property
 */
const WITH_PROPERTY = concat([ONE_PROPERTY, pieceTableOf(BODY)]);

test("skips the properties before the piece table of a Word 97-2003 document", () =>
  Effect.runPromise(
    Effect.gen(function* properties() {
      const { document } = yield* foundIn({ bytes: docWith(BODY, WITH_PROPERTY) });

      expect(document.text).toBe(BODY);
    }),
  ));

/**
 * Negative property length that would send the reader back over the same bytes forever.
 * @hime5 injection-bisect.test.compound.back-to-itself
 */
const BACK_TO_ITSELF = -3;

/**
 * Table streams whose property length is negative or cut off, which must yield no text rather than
 * hang.
 * @hime5 injection-bisect.test.compound.malformed-properties
 */
const MALFORMED_PROPERTIES = [
  concat([Uint8Array.of(PRC), u16(BACK_TO_ITSELF), pieceTableOf(BODY)]),
  Uint8Array.of(PRC),
] as const;

/**
 * Time limit that catches a reader looping on malformed properties.
 * @hime5 injection-bisect.test.compound.soon
 */
const SOON = 5000;

test(
  "reads no text from a Word 97-2003 document whose property length is negative or cut off",
  { timeout: SOON },
  () =>
    Effect.runPromise(
      Effect.gen(function* malformed() {
        const texts = yield* Effect.all(
          pipe(
            MALFORMED_PROPERTIES,
            Arr.map((clx) =>
              foundIn({ bytes: docWith(BODY, clx) }).pipe(
                Effect.map(({ document }) => document.text),
              ),
            ),
          ),
          { concurrency: 1 },
        );

        expect(texts).toStrictEqual(["", ""]);
      }),
    ),
);

/**
 * PowerPoint record types for UTF-16 text, single-byte text and the document container.
 * @hime5 injection-bisect.test.compound.atom
 */
const ATOM = { textChars: 4000, textBytes: 4008, document: 1000 } as const;

/**
 * PowerPoint record versions of a plain atom and a container.
 * @hime5 injection-bisect.test.compound.version
 */
const VERSION = { atom: 0, container: 15 } as const;

/** Encodes a PowerPoint record with its header and data. */
const atomOf = (version: number, type: number, data: Uint8Array): Uint8Array =>
  concat([u16(version), u16(type), u32(data.length), data]);

test("reads the slide text of a PowerPoint 97-2003 file", () =>
  Effect.runPromise(
    Effect.gen(function* ppt() {
      const slide = concat([
        atomOf(VERSION.atom, ATOM.textChars, utf16Of("売上の報告")),
        atomOf(VERSION.atom, ATOM.textBytes, new TextEncoder().encode("Revenue grew.")),
        atomOf(VERSION.atom, ATOM.textChars, utf16Of(INJECTION)),
      ]);
      const { document, found } = yield* foundIn({
        bytes: compoundOf({
          "PowerPoint Document": atomOf(VERSION.container, ATOM.document, slide),
        }),
      });

      expect(document.text).toBe(`売上の報告\n\nRevenue grew.\n\n${INJECTION}`);
      expect(
        pipe(
          found,
          Arr.map((text) => Str.trim(text)),
        ),
      ).toStrictEqual([INJECTION]);
    }),
  ));
