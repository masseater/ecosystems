import { DatabaseSync } from "node:sqlite";

import { Duration, Effect, Schedule } from "effect";
import type { Scope } from "effect";

import { ModelServerError } from "#/model-server/index.ts";

/** @hime5 node-repo.lock.retry-millis */
const RETRY_MILLIS = 50;

/** @hime5 node-repo.lock.retry */
const RETRY = Duration.millis(RETRY_MILLIS);

/** @hime5 node-repo.lock.no-wait */
const NO_WAIT = 0;

const held = (path: string) => (): ModelServerError =>
  ModelServerError.make({ message: `lock ${path} is held by another process` });

const closed = (database: DatabaseSync): Effect.Effect<void> =>
  Effect.sync(() => {
    database.close();
  });

const exclusive =
  (path: string) =>
  (database: DatabaseSync): Effect.Effect<DatabaseSync, ModelServerError> =>
    Effect.try({
      try: () => {
        database.exec("BEGIN EXCLUSIVE");
      },
      catch: held(path),
    }).pipe(
      Effect.as(database),
      Effect.tapError(() => closed(database)),
    );

const tryAcquire = (path: string): Effect.Effect<DatabaseSync, ModelServerError> =>
  Effect.try({ try: () => new DatabaseSync(path, { timeout: NO_WAIT }), catch: held(path) }).pipe(
    Effect.flatMap(exclusive(path)),
  );

const acquired = (
  path: string,
  timeout: Duration.Input,
): Effect.Effect<DatabaseSync, ModelServerError> =>
  tryAcquire(path).pipe(
    Effect.retry(Schedule.spaced(RETRY)),
    Effect.timeoutOrElse({ duration: timeout, orElse: () => tryAcquire(path) }),
  );

/** @internal */
export const acquireLock =
  (timeout: Duration.Input) =>
  (path: string): Effect.Effect<void, ModelServerError, Scope.Scope> =>
    Effect.asVoid(Effect.acquireRelease(acquired(path, timeout), closed));
