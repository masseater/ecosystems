import { Array as Arr, Boolean as Bool, Effect, FileSystem, Path, pipe } from "effect";

/**
 * How many glob matches are checked at once when deciding which are folders.
 * @hime5 intent-book.expand-directories.check-concurrency
 */
const CHECK_CONCURRENCY = 4;

/**
 * Resolves a glob to the real folders it matches, keeping the pattern itself when it matches none.
 */
const matchingDirectories = Effect.fn("matchingDirectories")(function* matchingDirectories(
  pattern: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const found = yield* fileSystem.glob(path.resolve(pattern));
  const kept = yield* Effect.filter(
    found,
    (candidate) =>
      fileSystem.stat(candidate).pipe(
        Effect.map((info) => info.type === "Directory"),
        Effect.orElseSucceed(() => false),
      ),
    { concurrency: CHECK_CONCURRENCY },
  );
  const real = yield* Effect.forEach(
    kept,
    (directory) => fileSystem.realPath(directory).pipe(Effect.orElseSucceed(() => directory)),
    { concurrency: CHECK_CONCURRENCY },
  );
  return Bool.match(Arr.isArrayNonEmpty(real), {
    onTrue: () => real,
    onFalse: () => [pattern],
  });
});

/**
 * Turns the folder patterns a user gave into a deduplicated list of folders, keeping any pattern
 * that cannot be expanded.
 * @internal
 */
export const expandDirectories = Effect.fn("expandDirectories")(function* expandDirectories(
  patterns: readonly string[],
) {
  const expanded = yield* Effect.forEach(
    patterns,
    (pattern) => matchingDirectories(pattern).pipe(Effect.orElseSucceed(() => [pattern])),
    { concurrency: 1 },
  );
  return pipe(expanded, Arr.flatten, Arr.dedupe);
});
