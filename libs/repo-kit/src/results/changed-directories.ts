import { Array as Arr, Effect, Option, pipe } from "effect";

import { RepositoryFiles } from "#/repository-files.ts";

/** @hime5 repo-kit.changed-directories.clock-grain */
const CLOCK_GRAIN = 10;

/** @hime5 repo-kit.changed-directories.stamp-concurrency */
const STAMP_CONCURRENCY = 64;

/** @hime5 repo-kit.changed-directories.never */
const NEVER = 0;

export const isBefore =
  (started: number) =>
  (modified: number): boolean =>
    modified < started - CLOCK_GRAIN;

const nearestTime = (directory: string): Effect.Effect<number, never, RepositoryFiles> =>
  Effect.gen(function* nearest() {
    const files = yield* RepositoryFiles;
    const stamp = yield* files.stamp(directory);
    if (Option.isSome(stamp)) {
      return stamp.value.modified;
    }
    const parent = files.dirname(directory);
    if (parent === directory) {
      return NEVER;
    }
    return yield* nearestTime(parent);
  });

export const changedDirectories = (
  started: number,
  directories: Iterable<string>,
): Effect.Effect<ReadonlySet<string>, never, RepositoryFiles> =>
  Effect.forEach(
    new Set(directories),
    (directory) => nearestTime(directory).pipe(Effect.map((time) => [directory, time] as const)),
    { concurrency: STAMP_CONCURRENCY },
  ).pipe(
    Effect.map((times) => {
      const changed = pipe(
        times,
        Arr.filter(([, time]) => !isBefore(started)(time)),
        Arr.map(([directory]) => directory),
      );
      return new Set(changed);
    }),
  );
