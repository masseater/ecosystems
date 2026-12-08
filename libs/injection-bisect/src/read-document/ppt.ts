import { Effect, Option, Array as Arr, String as Str, pipe } from "effect";

import type { Reader } from "#/document/index.ts";

import { hasStream, streamOf, utf16le, viewOf } from "./cfb.ts";

/**
 * Compound file stream that holds the slides of a legacy PowerPoint file.
 * @hime5 injection-bisect.ppt.stream
 */
const STREAM = "PowerPoint Document";

/**
 * Byte size of a record header in a PowerPoint stream.
 * @hime5 injection-bisect.ppt.header
 */
const HEADER = 8;

/**
 * Offset of the record type within a record header.
 * @hime5 injection-bisect.ppt.type
 */
const TYPE = 2;

/**
 * Offset of the record body length within a record header.
 * @hime5 injection-bisect.ppt.length
 */
const LENGTH = 4;

/**
 * Modulus that extracts the 4-bit record version from the first header field.
 * @hime5 injection-bisect.ppt.versions
 */
const VERSIONS = 16;

/**
 * Record version that marks a container whose children follow its header.
 * @hime5 injection-bisect.ppt.container
 */
const CONTAINER = 15;

/**
 * Offset where walking the records of a stream starts.
 * @hime5 injection-bisect.ppt.none
 */
const NONE = 0;

/**
 * Byte order of numbers in PowerPoint record headers.
 * @hime5 injection-bisect.ppt.little-endian
 */
const LITTLE_ENDIAN = true;

/**
 * Decodes slide text stored as one byte per character.
 * @hime5 injection-bisect.ppt.latin1
 */
const latin1 = new TextDecoder("latin1");

/**
 * Record types of the atoms that carry slide text.
 * @hime5 injection-bisect.ppt.atom
 */
const ATOM = { textChars: 4000, textBytes: 4008, cString: 4026 } as const;

/**
 * Text decoder for each text atom type, by how the atom stores characters.
 * @hime5 injection-bisect.ppt.decoders
 */
const DECODERS = new Map<number, TextDecoder>([
  [ATOM.textChars, utf16le],
  [ATOM.cString, utf16le],
  [ATOM.textBytes, latin1],
]);

/** One record read from the stream: where the next one starts and any text it carries. */
interface Atom {
  readonly next: number;
  readonly text: readonly string[];
}

/** Reads the record at a position, stepping into containers and over other records. */
const atomAt =
  (stream: Uint8Array) =>
  (position: number): Atom => {
    const view = viewOf(stream);
    const version = view.getUint16(position, LITTLE_ENDIAN) % VERSIONS;
    const length = view.getUint32(position + LENGTH, LITTLE_ENDIAN);
    const body = position + HEADER;
    const text = Option.fromNullishOr(
      DECODERS.get(view.getUint16(position + TYPE, LITTLE_ENDIAN)),
    ).pipe(
      Option.map((decoder) => decoder.decode(stream.subarray(body, body + length))),
      Option.toArray,
    );
    if (version === CONTAINER) {
      return { next: body, text };
    }
    return { next: body + length, text };
  };

/** Every slide text found by walking the records of the stream. */
const textsOf = (stream: Uint8Array): readonly string[] => {
  const atom = atomAt(stream);
  const texts: string[] = [];
  let position = NONE;
  while (position + HEADER <= stream.length) {
    const { next, text } = atom(position);
    texts.push(...text);
    position = next;
  }
  return texts;
};

/** Turns PowerPoint line and vertical-tab breaks into newlines and trims the text. */
const tidied = (text: string): string =>
  pipe(text, Str.replaceAll("\r", "\n"), Str.replaceAll("\u000B", "\n"), Str.trim);

/**
 * Reads a legacy binary PowerPoint file into its slide text.
 * @hime5 injection-bisect.ppt.reader
 */
export const pptReader: Reader = {
  format: "ppt",
  extensions: [".ppt", ".pps", ".pot"],
  accepts: hasStream((name) => name === STREAM),
  read: (bytes) =>
    streamOf(bytes)(STREAM).pipe(
      Effect.map((document) => ({
        text: pipe(
          textsOf(document),
          Arr.map((text) => tidied(text)),
          Arr.filter((text) => text !== ""),
          Arr.join("\n\n"),
        ),
        format: "plain",
      })),
    ),
};
