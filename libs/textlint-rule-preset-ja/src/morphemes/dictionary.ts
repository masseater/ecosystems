import { ZipEntry } from "node:zlib";

import { localDirectory } from "@r_masseater/node-repo/local-state";
import { Array as Arr, Effect, FileSystem, Path, Schema, pipe } from "effect";
import type { PlatformError } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { version } from "lindera";

/** @hime5 textlint-rule-preset-ja.dictionary.owner */
const OWNER = "textlint-rule-preset-ja";

/** @hime5 textlint-rule-preset-ja.dictionary.dictionary */
const DICTIONARY = "lindera-ipadic";

const taggedError = Schema.TaggedError;

class DictionaryError extends taggedError<DictionaryError, { readonly brand: unique symbol }>()(
  "DictionaryError",
  { message: Schema.String },
) {}

const urlOf = (release: string): string =>
  `https://github.com/lindera/lindera/releases/download/v${release}/${DICTIONARY}-${release}.zip`;

const unzipFailed = (cause: unknown): DictionaryError =>
  DictionaryError.make({ message: `could not unzip the dictionary: ${String(cause)}` });

const extract = (archive: Uint8Array): Effect.Effect<readonly ZipEntry[], DictionaryError> =>
  Effect.try({
    try: () =>
      pipe(
        Arr.fromIterable(ZipEntry.read(archive)),
        Arr.filter((entry) => !entry.isDirectory),
      ),
    catch: unzipFailed,
  });

const downloadFailed =
  (url: string) =>
  (cause: unknown): DictionaryError =>
    DictionaryError.make({ message: `could not download ${url}: ${String(cause)}` });

const fetched = (url: string): Effect.Effect<ArrayBuffer, DictionaryError, HttpClient.HttpClient> =>
  HttpClient.get(url).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap((response) => response.arrayBuffer),
    Effect.mapError(downloadFailed(url)),
  );

const download = Effect.fn(function* download(url: string) {
  const archive = yield* fetched(url);
  return yield* extract(new Uint8Array(archive));
});

const writeEntry = Effect.fn(function* writeEntry(into: string, entry: ZipEntry) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const bytes = yield* Effect.tryPromise({ try: () => entry.content(), catch: unzipFailed });
  const file = path.join(into, entry.name);
  yield* fs.makeDirectory(path.dirname(file), { recursive: true });
  yield* fs.writeFile(file, bytes);
});

const unpack = (
  entries: readonly ZipEntry[],
  into: string,
): Effect.Effect<
  void,
  DictionaryError | PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> => Effect.forEach(entries, (entry) => writeEntry(into, entry), { concurrency: 1, discard: true });

/** @internal */
export const dictionaryPath = Effect.fn(function* dictionaryPath() {
  const path = yield* Path.Path;
  const release = version();
  const directory = yield* localDirectory({
    owner: OWNER,
    name: `${DICTIONARY}-${release}`,
    fill: (into) =>
      download(urlOf(release)).pipe(Effect.flatMap((entries) => unpack(entries, into))),
  });
  return path.join(directory, DICTIONARY);
});
