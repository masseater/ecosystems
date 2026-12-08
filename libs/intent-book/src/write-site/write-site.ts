import { Effect, FileSystem, Path } from "effect";

import type { SiteFile } from "#/site-file.ts";

/** @hime5 intent-book.write-site.file-concurrency How many site files are written at once. */
const FILE_CONCURRENCY = 16;

const writeFile = Effect.fn("writeFile")(function* writeFile(directory: string, file: SiteFile) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const target = path.join(directory, file.path);
  yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true });
  yield* fileSystem.writeFileString(target, file.content);
});

/** @internal */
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
