import { Option, Record as Rec, pipe } from "effect";

/**
 * Bytes in one word of the native addon's output.
 * @hime5 lint-host.words.word
 */
export const WORD = 4;

/**
 * Words that describe one string: its offset and length.
 * @hime5 lint-host.words.string-words
 */
export const STRING_WORDS = 2;

/**
 * Value of a missing word.
 * @hime5 lint-host.words.empty
 */
const EMPTY = 0;

/**
 * Position of a string's length after its offset.
 * @hime5 lint-host.words.length
 */
const LENGTH = 1;

/** Copies a buffer when it does not start on a word boundary, so it can be read as words. */
export const aligned = (buffer: Uint8Array): Uint8Array =>
  Option.match(
    Option.liftPredicate(buffer, ({ byteOffset }) => byteOffset % WORD === EMPTY),
    {
      onNone: () => Uint8Array.from(buffer),
      onSome: (value) => value,
    },
  );

/** Reads one word, or zero when it is missing. */
export const wordAt =
  (words: Uint32Array) =>
  (index: number): number =>
    words[index] ?? EMPTY;

/** Reads named fields from the header of the addon's output. */
export const fieldsOf =
  (header: Uint32Array) =>
  <Name extends string>(fields: Readonly<Record<Name, number>>): Readonly<Record<Name, number>> =>
    pipe(
      fields,
      Rec.map((index) => wordAt(header)(index)),
    );

/** Reads a run of words from the addon's output. */
export const wordsOf =
  (buffer: Uint8Array) =>
  (at: number, count: number): Uint32Array =>
    new Uint32Array(buffer.buffer, buffer.byteOffset + at * WORD, count);

/** Reads the strings the addon's output describes, decoding each once. */
export const spanText =
  (words: Uint32Array) =>
  (blob: Uint8Array, encoding: string) =>
  (spansAt: number, unit: number): ((index: number) => string) => {
    const decoder = new TextDecoder(encoding);
    const cache = new Map<number, string>();
    const read = (index: number): string => {
      const at = spansAt + index * STRING_WORDS;
      const offset = wordAt(words)(at) * unit;
      const value = decoder.decode(
        blob.subarray(offset, offset + wordAt(words)(at + LENGTH) * unit),
      );
      cache.set(index, value);
      return value;
    };
    return (index) => Option.getOrElse(Option.fromNullishOr(cache.get(index)), () => read(index));
  };
