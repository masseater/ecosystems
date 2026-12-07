import { burn } from "@kenjiuno/msgreader/lib/Burner.js";
import { TypeEnum } from "@kenjiuno/msgreader/lib/Reader.js";
import { Option, Array as Arr, Record as Rec, String as Str, pipe } from "effect";

/**
 * Offset from a stream's position to its directory entry index, since entry zero is the root.
 * @hime5 injection-bisect.test.compound.next-entry
 */
const NEXT = 1;

/**
 * Index of the single code unit read from a letter, also used as the fallback unit.
 * @hime5 injection-bisect.test.compound.first-unit
 */
const FIRST = 0;

/** Reads the code point of one letter, falling back to zero when the letter is empty. */
const unitOf = (letter: string): number =>
  Option.getOrElse(Str.codePointAt(FIRST)(letter), () => FIRST);

/** Encodes text as little-endian UTF-16 bytes, the way Outlook stores string streams. */
export const utf16Of = (text: string): Uint8Array =>
  new Uint8Array(Uint16Array.from(Str.split("")(text), (letter) => unitOf(letter)).buffer);

/**
 * Builds an OLE compound file holding the given named streams under the root entry, so tests can
 * fake a .msg file.
 */
export const compoundOf = (streams: Readonly<Record<string, Uint8Array>>): Uint8Array => {
  const entries = Rec.toEntries(streams);
  return burn([
    {
      name: "Root Entry",
      type: TypeEnum.ROOT,
      length: 0,
      children: pipe(
        entries,
        Arr.map((_entry, index) => index + NEXT),
      ),
    },
    ...pipe(
      entries,
      Arr.map(([name, data]) => ({
        name,
        type: TypeEnum.DOCUMENT,
        length: data.length,
        binaryProvider: () => data,
      })),
    ),
  ]);
};
