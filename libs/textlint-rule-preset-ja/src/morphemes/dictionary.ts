import { ZipEntry } from "node:zlib";

import { cacheRootEffect } from "@r_masseater/node-repo/cache";
import { Array as Arr, Effect, FileSystem, Path, Schema, pipe } from "effect";
import type { PlatformError } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { version } from "lindera";

/** @hime5 textlint-rule-preset-ja.dictionary.cache */
const CACHE = "textlint-rule-preset-ja";

/** @hime5 textlint-rule-preset-ja.dictionary.dictionary */
const DICTIONARY = "lindera-ipadic";

/** @hime5 textlint-rule-preset-ja.dictionary.ready */
const READY = "metadata.json";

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

const install = Effect.fn(function* install(root: string, release: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const entries = yield* download(urlOf(release));
  yield* fs.makeDirectory(root, { recursive: true });
  const staging = yield* fs.makeTempDirectory({ directory: root });
  yield* unpack(entries, staging);
  yield* fs.rename(path.join(staging, DICTIONARY), path.join(root, DICTIONARY)).pipe(Effect.ignore);
  yield* fs.remove(staging, { recursive: true }).pipe(Effect.ignore);
});

/** @internal */
export const dictionaryPath = Effect.fn(function* dictionaryPath() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const release = version();
  const root = yield* cacheRootEffect([CACHE, `${DICTIONARY}-${release}`]);
  const target = path.join(root, DICTIONARY);
  const ready = yield* fs.exists(path.join(target, READY));
  if (!ready) {
    yield* install(root, release);
  }
  return target;
});
