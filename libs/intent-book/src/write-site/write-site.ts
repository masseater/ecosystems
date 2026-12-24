import { Array as Arr, Effect, FileSystem, Path, Schema, pipe } from "effect";

import { ASSET_DIRECTORY } from "#/build-site/index.ts";
import type { SiteFile } from "#/site-file.ts";

/** @hime5 intent-book.write-site.file-concurrency */
const FILE_CONCURRENCY = 16;

const taggedError = Schema.TaggedError;

export class OtherFilesError extends taggedError<
  OtherFilesError,
  { readonly brand: unique symbol }
>()("OtherFilesError", { directory: Schema.String, reason: Schema.String }) {}

const writeFile = Effect.fn(function* writeFile(directory: string, file: SiteFile) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const target = path.join(directory, file.path);
  yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true });
  yield* fileSystem.writeFileString(target, file.content);
});

const requireOwnDirectory = Effect.fn(function* requireOwnDirectory(directory: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const exists = yield* fileSystem.exists(directory);
  if (!exists) {
    return directory;
  }
  const entries = yield* fileSystem.readDirectory(directory);
  if (Arr.isReadonlyArrayEmpty(entries) || Arr.contains(entries, ASSET_DIRECTORY)) {
    return directory;
  }
  return yield* OtherFilesError.make({
    directory,
    reason: `every build deletes the --out directory, and this one holds files that intent-book did not write (it has no ${ASSET_DIRECTORY}/); name a directory of its own`,
  });
});

const cleared = Effect.fn(function* cleared(directory: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const own = path.join(directory, ASSET_DIRECTORY);
  yield* fileSystem.makeDirectory(own, { recursive: true });
  const pages = yield* fileSystem.readDirectory(directory);
  const assets = yield* fileSystem.readDirectory(own);
  const old = [
    ...pipe(
      pages,
      Arr.filter((entry) => entry !== ASSET_DIRECTORY),
      Arr.map((entry) => path.join(directory, entry)),
    ),
    ...pipe(
      assets,
      Arr.map((entry) => path.join(own, entry)),
    ),
  ];
  yield* Effect.forEach(old, (entry) => fileSystem.remove(entry, { recursive: true }), {
    concurrency: FILE_CONCURRENCY,
  });
});

/** @internal */
export const writeSite = Effect.fn(function* writeSite(
  directory: string,
  files: readonly SiteFile[],
) {
  yield* requireOwnDirectory(directory);
  yield* cleared(directory);
  yield* Effect.forEach(files, (file) => writeFile(directory, file), {
    concurrency: FILE_CONCURRENCY,
  });
});
