import { Effect, Option, Array as Arr, String as Str, pipe } from "effect";

import type { Reader } from "#/document/index.ts";

import { hasStream, streamOf, utf16le, viewOf } from "./cfb.ts";

/** @hime5 injection-bisect.ppt.stream Compound file stream that holds the slides of a legacy PowerPoint file. */
const STREAM = "PowerPoint Document";

/** @hime5 injection-bisect.ppt.header Byte size of a record header in a PowerPoint stream. */
const HEADER = 8;

/** @hime5 injection-bisect.ppt.type Offset of the record type within a record header. */
const TYPE = 2;

/** @hime5 injection-bisect.ppt.length Offset of the record body length within a record header. */
const LENGTH = 4;

/** @hime5 injection-bisect.ppt.versions Modulus that extracts the 4-bit record version from the first header field. */
const VERSIONS = 16;

/** @hime5 injection-bisect.ppt.container Record version that marks a container whose children follow its header. */
const CONTAINER = 15;

/** @hime5 injection-bisect.ppt.none Offset where walking the records of a stream starts. */
const NONE = 0;

/** @hime5 injection-bisect.ppt.little-endian Byte order of numbers in PowerPoint record headers. */
const LITTLE_ENDIAN = true;

/** @hime5 injection-bisect.ppt.latin1 Decodes slide text stored as one byte per character. */
const latin1 = new TextDecoder("latin1");

/** @hime5 injection-bisect.ppt.atom Record types of the atoms that carry slide text. */
const ATOM = { textChars: 4000, textBytes: 4008, cString: 4026 } as const;

/** @hime5 injection-bisect.ppt.decoders Text decoder for each text atom type, by how the atom stores characters. */
const DECODERS = new Map<number, TextDecoder>([
  [ATOM.textChars, utf16le],
  [ATOM.cString, utf16le],
  [ATOM.textBytes, latin1],
]);

interface Atom {
  readonly next: number;
  readonly text: readonly string[];
}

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

const tidied = (text: string): string =>
  pipe(text, Str.replaceAll("\r", "\n"), Str.replaceAll("\u000B", "\n"), Str.trim);

/** @hime5 injection-bisect.ppt.reader Reads a legacy binary PowerPoint file into its slide text. */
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
