import { Duration, Effect, FileSystem, Option, Schedule, Schema, pipe } from "effect";
import type { Scope } from "effect";

import { ModelServerError } from "#/model-server/index.ts";

/** @hime5 node-repo.lock.retry-millis Milliseconds between attempts to take a held lock file. */
const RETRY_MILLIS = 50;

/** @hime5 node-repo.lock.retry Interval between attempts to take a held lock file. */
const RETRY = Duration.millis(RETRY_MILLIS);

/** @hime5 node-repo.lock.signal-probe Signal number that only checks whether a process exists, without affecting it. */
const SIGNAL_PROBE = 0;

/** @hime5 node-repo.lock.unknown-holder Text naming the lock holder when the lock file holds no readable process id. */
const UNKNOWN_HOLDER = "unknown";

const isAlive = (pid: number): boolean => {
  try {
    return globalThis.process.kill(pid, SIGNAL_PROBE);
  } catch {
    return false;
  }
};

const decodePid = Schema.decodeUnknownOption(
  Schema.FiniteFromString.pipe(Schema.decodeTo(Schema.Int)),
);

const holderOf = (
  path: string,
): Effect.Effect<Option.Option<number>, never, FileSystem.FileSystem> =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fs) => fs.readFileString(path)),
    Effect.map(decodePid),
    Effect.orElseSucceed(Option.none),
  );

const heldBy = (path: string, holder: Option.Option<number>): ModelServerError =>
  ModelServerError.make({
    message: `lock ${path} is held by ${pipe(
      holder,
      Option.map(String),
      Option.getOrElse(() => UNKNOWN_HOLDER),
    )}`,
  });

const clearStale = Effect.fnUntraced(function* clearStale(path: string) {
  const fs = yield* FileSystem.FileSystem;
  const holder = yield* holderOf(path);
  if (Option.exists(holder, (pid) => !isAlive(pid))) {
    yield* fs.remove(path, { force: true }).pipe(Effect.ignore);
  }
  return yield* heldBy(path, holder);
});

const tryAcquire = (path: string): Effect.Effect<void, ModelServerError, FileSystem.FileSystem> =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fs) => fs.writeFileString(path, `${globalThis.process.pid}`, { flag: "wx" })),
    Effect.catchTag("PlatformError", () => clearStale(path)),
  );

const release = (path: string): Effect.Effect<void, never, FileSystem.FileSystem> =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fs) => fs.remove(path, { force: true })),
    Effect.ignore,
  );

const acquireWithin = (
  path: string,
  timeout: Duration.Input,
): Effect.Effect<void, ModelServerError, FileSystem.FileSystem> =>
  tryAcquire(path).pipe(
    Effect.retry(Schedule.spaced(RETRY)),
    Effect.timeoutOrElse({ duration: timeout, orElse: () => tryAcquire(path) }),
  );

/** @internal */
export const acquireLock =
  (timeout: Duration.Input) =>
  (path: string): Effect.Effect<void, ModelServerError, FileSystem.FileSystem | Scope.Scope> =>
    Effect.acquireRelease(acquireWithin(path, timeout), () => release(path));
