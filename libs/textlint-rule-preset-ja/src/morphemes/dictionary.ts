import { promisify } from "node:util";

import { cacheRootEffect } from "@r_masseater/node-repo/cache";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Path,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";
import type { PlatformError } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { unzip } from "fflate";
import type { UnzipCallback, Unzipped } from "fflate";
import { version } from "lindera";

/** @hime5 textlint-rule-preset-ja.dictionary.cache Cache directory of this preset. */
const CACHE = "textlint-rule-preset-ja";

/** @hime5 textlint-rule-preset-ja.dictionary.dictionary Name of the Japanese dictionary Lindera tokenizes with. */
const DICTIONARY = "lindera-ipadic";

/** @hime5 textlint-rule-preset-ja.dictionary.ready File whose presence shows the dictionary is fully unpacked. */
const READY = "metadata.json";

/** @hime5 textlint-rule-preset-ja.dictionary.directory-entry Ending of an archive entry that is a directory. */
const DIRECTORY_ENTRY = "/";

const taggedError = Schema.TaggedError;

class DictionaryError extends taggedError<DictionaryError, { readonly brand: unique symbol }>()(
  "DictionaryError",
  { message: Schema.String },
) {}

const unzipAsync = promisify((archive: Uint8Array, done: UnzipCallback): void => {
  unzip(archive, done);
});

const urlOf = (release: string): string =>
  `https://github.com/lindera/lindera/releases/download/v${release}/${DICTIONARY}-${release}.zip`;

const extract = (archive: Uint8Array): Effect.Effect<Unzipped, DictionaryError> =>
  Effect.tryPromise({
    try: () => unzipAsync(archive),
    catch: (cause) =>
      DictionaryError.make({ message: `could not unzip the dictionary: ${String(cause)}` }),
  });

const download = Effect.fn("textlint-ja.downloadDictionary")(function* download(url: string) {
  const response = yield* HttpClient.get(url).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
  );
  const archive = yield* response.arrayBuffer;
  return yield* extract(new Uint8Array(archive));
});

const writeEntry = Effect.fn("textlint-ja.writeDictionaryFile")(function* writeEntry(
  into: string,
  name: string,
  bytes: Uint8Array,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = path.join(into, name);
  yield* fs.makeDirectory(path.dirname(file), { recursive: true });
  yield* fs.writeFile(file, bytes);
});

const unpack = (
  entries: Unzipped,
  into: string,
): Effect.Effect<void, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.forEach(
    pipe(
      Rec.toEntries(entries),
      Arr.filter(([name]) => !Str.endsWith(DIRECTORY_ENTRY)(name)),
    ),
    ([name, bytes]) => writeEntry(into, name, bytes),
    { concurrency: 1, discard: true },
  );

const install = Effect.fn("textlint-ja.installDictionary")(function* install(
  root: string,
  release: string,
) {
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
export const dictionaryPath = Effect.fn("textlint-ja.dictionaryPath")(function* dictionaryPath() {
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
