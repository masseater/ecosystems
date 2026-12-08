import { Duration, Effect, FileSystem, Option, Schedule, Schema, pipe } from "effect";
import type { Scope } from "effect";

import { ModelServerError } from "#/model-server/index.ts";

/**
 * Milliseconds between attempts to take a held lock file.
 * @hime5 node-repo.lock.retry-millis
 */
const RETRY_MILLIS = 50;

/**
 * Interval between attempts to take a held lock file.
 * @hime5 node-repo.lock.retry
 */
const RETRY = Duration.millis(RETRY_MILLIS);

/**
 * Signal number that only checks whether a process exists, without affecting it.
 * @hime5 node-repo.lock.signal-probe
 */
const SIGNAL_PROBE = 0;

/**
 * Text naming the lock holder when the lock file holds no readable process id.
 * @hime5 node-repo.lock.unknown-holder
 */
const UNKNOWN_HOLDER = "unknown";

/** Tells whether a process with the given id is still running. */
const isAlive = (pid: number): boolean => {
  try {
    return globalThis.process.kill(pid, SIGNAL_PROBE);
  } catch {
    return false;
  }
};

/** Reads a process id from the text of a lock file. */
const decodePid = Schema.decodeUnknownOption(
  Schema.FiniteFromString.pipe(Schema.decodeTo(Schema.Int)),
);

/** Reads the process id written in a lock file, if the file exists and holds one. */
const holderOf = (
  path: string,
): Effect.Effect<Option.Option<number>, never, FileSystem.FileSystem> =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fs) => fs.readFileString(path)),
    Effect.map(decodePid),
    Effect.orElseSucceed(Option.none),
  );

/** Error saying which process holds a lock that could not be taken. */
const heldBy = (path: string, holder: Option.Option<number>): ModelServerError =>
  ModelServerError.make({
    message: `lock ${path} is held by ${pipe(
      holder,
      Option.map(String),
      Option.getOrElse(() => UNKNOWN_HOLDER),
    )}`,
  });

/** Removes a lock file whose holder has died, then fails so the caller tries again. */
const clearStale = Effect.fnUntraced(function* clearStale(path: string) {
  const fs = yield* FileSystem.FileSystem;
  const holder = yield* holderOf(path);
  if (Option.exists(holder, (pid) => !isAlive(pid))) {
    yield* fs.remove(path, { force: true }).pipe(Effect.ignore);
  }
  return yield* heldBy(path, holder);
});

/** Creates the lock file with this process's id, failing when it already exists. */
const tryAcquire = (path: string): Effect.Effect<void, ModelServerError, FileSystem.FileSystem> =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fs) => fs.writeFileString(path, `${globalThis.process.pid}`, { flag: "wx" })),
    Effect.catchTag("PlatformError", () => clearStale(path)),
  );

/** Deletes the lock file, ignoring any failure. */
const release = (path: string): Effect.Effect<void, never, FileSystem.FileSystem> =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fs) => fs.remove(path, { force: true })),
    Effect.ignore,
  );

/** Keeps trying to take the lock until the timeout, then makes one last attempt. */
const acquireWithin = (
  path: string,
  timeout: Duration.Input,
): Effect.Effect<void, ModelServerError, FileSystem.FileSystem> =>
  tryAcquire(path).pipe(
    Effect.retry(Schedule.spaced(RETRY)),
    Effect.timeoutOrElse({ duration: timeout, orElse: () => tryAcquire(path) }),
  );

/**
 * Holds a lock file for the life of the scope so only one process starts the model server.
 * @internal
 */
export const acquireLock =
  (timeout: Duration.Input) =>
  (path: string): Effect.Effect<void, ModelServerError, FileSystem.FileSystem | Scope.Scope> =>
    Effect.acquireRelease(acquireWithin(path, timeout), () => release(path));
