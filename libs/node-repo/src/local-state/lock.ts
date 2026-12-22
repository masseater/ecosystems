import { Effect, Layer } from "effect";
import type { FileSystem, Path, Scope } from "effect";
import { SqlClient } from "effect/sql";

import { databaseAt } from "./database.ts";
import { placeOf } from "./place.ts";
import type { Place } from "./place.ts";

/** @hime5 node-repo.local-state.lock.extension */
const LOCK_EXTENSION = ".lock";

/** @hime5 node-repo.local-state.lock.no-wait */
const NO_WAIT = "0 millis";

/** @hime5 node-repo.local-state.lock.claimed */
const claimed = SqlClient.SqlClient.pipe(
  Effect.flatMap((sql) => sql`BEGIN IMMEDIATE`),
  Effect.as(true),
  Effect.orElseSucceed(() => false),
);

/** @internal */
export const lockOf = (
  place: Place,
): Effect.Effect<Effect.Effect<boolean>, never, FileSystem.FileSystem | Path.Path | Scope.Scope> =>
  Effect.gen(function* lock() {
    const file = yield* placeOf({ ...place, name: `${place.name}${LOCK_EXTENSION}` });
    return yield* databaseAt(file, { disableWAL: true, busyTimeout: NO_WAIT }).pipe(
      Layer.build,
      Effect.orDie,
      Effect.map((database) => Effect.provideContext(claimed, database)),
    );
  });
