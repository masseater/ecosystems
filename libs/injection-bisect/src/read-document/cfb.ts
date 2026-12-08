import { find, read } from "cfb";
import type { CFB$Container } from "cfb";
import { Effect, Option, Result, Array as Arr, pipe } from "effect";

import { ReadError, readErrorOf } from "#/document/index.ts";

/**
 * Radix used to pick one bit out of a flag word.
 * @hime5 injection-bisect.cfb.bit-radix
 */
const BIT = 2;

/**
 * Value of a bit that is on.
 * @hime5 injection-bisect.cfb.set-bit
 */
const SET = 1;

/**
 * Decodes the UTF-16 little-endian text stored in Office binary formats.
 * @hime5 injection-bisect.cfb.utf16le
 */
export const utf16le = new TextDecoder("utf-16le");

/** Gives a DataView over exactly the given bytes for reading binary fields. */
export const viewOf = (bytes: Uint8Array): DataView =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Tells whether a flag bit is set in a numeric field. */
export const hasFlag =
  (flag: number) =>
  (value: number): boolean =>
    Math.floor(value / flag) % BIT === SET;

/** Parses bytes as an OLE compound file, the container of legacy Office documents. */
const containerOf = (bytes: Uint8Array): Result.Result<CFB$Container, ReadError> =>
  Result.try({
    try: () => read(bytes, { type: "array" }),
    catch: readErrorOf,
  });

/**
 * Tells whether bytes are a compound file holding a stream with a matching name, to recognize a
 * legacy Office format.
 */
export const hasStream =
  (matches: (name: string) => boolean) =>
  (bytes: Uint8Array): boolean =>
    Result.match(containerOf(bytes), {
      onFailure: () => false,
      onSuccess: ({ FileIndex }) =>
        pipe(
          FileIndex,
          Arr.some(({ name }) => matches(name)),
        ),
    });

/** Reads one named stream out of a compound file. */
export const streamOf =
  (bytes: Uint8Array) =>
  (name: string): Effect.Effect<Uint8Array, ReadError> =>
    Effect.fromResult(containerOf(bytes)).pipe(
      Effect.flatMap((container) =>
        Effect.fromOption(Option.fromNullishOr(find(container, name))).pipe(
          Effect.mapError(() => ReadError.make({ reason: `missing stream: ${name}` })),
        ),
      ),
      Effect.map(({ content }) => Uint8Array.from(content)),
    );
