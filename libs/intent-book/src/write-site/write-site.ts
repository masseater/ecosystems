import { Effect, FileSystem, Path } from "effect";

import type { SiteFile } from "#/site-file.ts";

/**
 * How many site files are written at once.
 * @hime5 intent-book.write-site.file-concurrency
 */
const FILE_CONCURRENCY = 16;

/** Writes one site file under the output folder, creating its parent folders. */
const writeFile = Effect.fn("writeFile")(function* writeFile(directory: string, file: SiteFile) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const target = path.join(directory, file.path);
  yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true });
  yield* fileSystem.writeFileString(target, file.content);
});

/**
 * Replaces the output folder with the built site, so no page from an earlier build remains.
 * @internal
 */
export const writeSite = Effect.fn("writeSite")(function* writeSite(
  directory: string,
  files: readonly SiteFile[],
) {
  const fileSystem = yield* FileSystem.FileSystem;
  yield* fileSystem.remove(directory, { recursive: true, force: true });
  yield* Effect.forEach(files, (file) => writeFile(directory, file), {
    concurrency: FILE_CONCURRENCY,
  });
});
