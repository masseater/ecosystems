import { Array as Arr, Effect, Predicate, Schema, pipe } from "effect";
import { Hex } from "effect/encoding";

const taggedError = Schema.TaggedError;

export class GunzipFailed extends taggedError<GunzipFailed, { readonly brand: unique symbol }>()(
  "GunzipFailed",
  { message: Schema.String },
) {}

/** @hime5 quinvaro.encoding.digest-input */
export type DigestInput = string | Uint8Array | readonly Uint8Array[];

const isUnshared = (bytes: Uint8Array): bytes is Uint8Array<ArrayBuffer> =>
  bytes.buffer instanceof ArrayBuffer;

const unshared = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => {
  if (isUnshared(bytes)) {
    return bytes;
  }
  return new Uint8Array(bytes);
};

const bytesOf = (input: DigestInput): Effect.Effect<ArrayBuffer | Uint8Array<ArrayBuffer>> => {
  if (Predicate.isString(input)) {
    return Effect.sync(() => new TextEncoder().encode(input));
  }
  if (input instanceof Uint8Array) {
    return Effect.sync(() => unshared(input));
  }
  return Effect.promise(() => new Blob(pipe(input, Arr.map(unshared))).arrayBuffer());
};

export const sha256Of = (input: DigestInput): Effect.Effect<string> =>
  bytesOf(input).pipe(
    Effect.flatMap((bytes) => Effect.promise(() => crypto.subtle.digest("SHA-256", bytes))),
    Effect.map((digest) => Hex.encode(new Uint8Array(digest))),
  );

export const gunzip = (bytes: Uint8Array): Effect.Effect<Uint8Array, GunzipFailed> =>
  Effect.tryPromise({
    try: () =>
      new Response(
        new Blob([Uint8Array.from(bytes)]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).bytes(),
    catch: (cause) => GunzipFailed.make({ message: String(cause) }),
  });
