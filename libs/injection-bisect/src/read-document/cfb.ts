import { find, read } from "cfb";
import type { CFB$Container } from "cfb";
import { Effect, Option, Result, Array as Arr, String as Str, pipe } from "effect";

import { ReadError, readErrorOf } from "#/document/index.ts";

/** @hime5 injection-bisect.cfb.bit-radix */
const BIT = 2;

/** @hime5 injection-bisect.cfb.start */
const START = 0;

/** @hime5 injection-bisect.cfb.set-bit */
const SET = 1;

/** @hime5 injection-bisect.cfb.utf16le */
export const utf16le = new TextDecoder("utf-16le");

export const viewOf = (bytes: Uint8Array): DataView =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

export const hasFlag =
  (flag: number) =>
  (value: number): boolean =>
    Math.floor(value / flag) % BIT === SET;

/** @hime5 injection-bisect.cfb.latin1 */
const latin1 = new TextDecoder("latin1");

/** @hime5 injection-bisect.cfb.signature */
const SIGNATURE = "\u00D0\u00CF\u0011\u00E0\u00A1\u00B1\u001A\u00E1";

const isContainer = (bytes: Uint8Array): boolean =>
  pipe(latin1.decode(bytes.subarray(START, SIGNATURE.length)), Str.startsWith(SIGNATURE));

const containerOf = (bytes: Uint8Array): Result.Result<CFB$Container, ReadError> => {
  if (!isContainer(bytes)) {
    return Result.fail(ReadError.make({ reason: "not a compound file" }));
  }
  return Result.try({
    try: () => read(bytes, { type: "array" }),
    catch: readErrorOf,
  });
};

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
