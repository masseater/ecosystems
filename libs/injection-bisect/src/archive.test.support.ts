import { Effect, Predicate, Stream, Record as Rec, Array as Arr, pipe } from "effect";
import { Tar } from "effect/encoding";
import { strToU8, zip } from "fflate";
import type { AsyncZippable } from "fflate";

/** Archive entries for tests, mapping each path to its text or bytes. */
export type Files = Readonly<Record<string, string | Uint8Array>>;

/**
 * Zip compression level that leaves an entry uncompressed, as EPUB requires for its mimetype file.
 * @hime5 injection-bisect.test.archive.stored
 */
const STORED = 0;

/**
 * Entry name of the EPUB media type file that must be stored uncompressed.
 * @hime5 injection-bisect.test.archive.mimetype
 */
const MIMETYPE = "mimetype";

/** Encodes text entries to UTF-8 and passes byte entries through. */
const bytesOf = (content: string | Uint8Array): Uint8Array => {
  if (Predicate.isString(content)) {
    return strToU8(content);
  }
  return content;
};

/** Turns a file into a zip entry, storing the mimetype file uncompressed. */
const entryOf = ([name, content]: readonly [string, string | Uint8Array]): readonly [
  string,
  AsyncZippable[string],
] => {
  if (name === MIMETYPE) {
    return [name, [bytesOf(content), { level: STORED }]];
  }
  return [name, bytesOf(content)];
};

/** Builds a zip archive of the given files for document parser tests. */
export const zipOf = (files: Files): Effect.Effect<Uint8Array> =>
  Effect.callback<Uint8Array>((resume) => {
    const entries = pipe(
      Rec.toEntries(files),
      Arr.map((entry) => entryOf(entry)),
      Rec.fromEntries,
    );
    zip(entries, (cause, zipped) => {
      if (cause !== null) {
        throw cause;
      }
      resume(Effect.succeed(zipped));
    });
  });

/** Builds a tar archive of the given files for document parser tests. */
export const tarOf = (files: Files): Effect.Effect<Uint8Array> =>
  Stream.fromIterable(
    pipe(
      Rec.toEntries(files),
      Arr.map(([name, content]) => Tar.file(name, content)),
    ),
  ).pipe(Stream.pipeThroughChannel(Tar.encode()), Stream.mkUint8Array, Effect.orDie);

/** Compresses bytes with gzip, used to make compressed tarballs in tests. */
export const gzipOf = (bytes: Uint8Array): Effect.Effect<Uint8Array> =>
  Effect.promise(() =>
    new Response(
      new Blob([Uint8Array.from(bytes)]).stream().pipeThrough(new CompressionStream("gzip")),
    ).bytes(),
  );
