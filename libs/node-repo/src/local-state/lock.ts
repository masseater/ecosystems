import { reasonOf } from "@r_masseater/quinvaro";
import { Effect, Layer, PlatformError, Predicate } from "effect";
import type { FileSystem, Path, Scope } from "effect";
import { SqlClient } from "effect/sql";
import type { SqlError } from "effect/sql";

import { databaseAt } from "./database.ts";
import { placeOf } from "./place.ts";
import type { Place } from "./place.ts";

/** @hime5 node-repo.local-state.lock.extension */
const LOCK_EXTENSION = ".lock";

/** @hime5 node-repo.local-state.lock.no-wait */
const NO_WAIT = "0 millis";

const unusable =
  (file: string) =>
  ({ reason: { cause } }: SqlError.SqlError): PlatformError.PlatformError =>
    PlatformError.systemError({
      _tag: "BadResource",
      module: "localState",
      method: "lock",
      pathOrDescriptor: file,
      description: reasonOf(cause),
      cause,
    });

const isHeldElsewhere = ({ reason }: SqlError.SqlError): boolean =>
  Predicate.isTagged(reason, "LockTimeoutError");

const claimOf = (
  file: string,
): Effect.Effect<boolean, PlatformError.PlatformError, SqlClient.SqlClient> =>
  SqlClient.SqlClient.pipe(
    Effect.flatMap((sql) => sql`BEGIN IMMEDIATE`),
    Effect.as(true),
    Effect.catchIf(isHeldElsewhere, () => Effect.succeed(false)),
    Effect.mapError(unusable(file)),
  );

/** @internal */
export const lockOf = (
  place: Place,
): Effect.Effect<
  Effect.Effect<boolean, PlatformError.PlatformError>,
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path | Scope.Scope
> =>
  Effect.gen(function* lock() {
    const file = yield* placeOf({ ...place, name: `${place.name}${LOCK_EXTENSION}` });
    return yield* databaseAt(file, { disableWAL: true, busyTimeout: NO_WAIT }).pipe(
      Layer.build,
      Effect.mapBoth({
        onFailure: unusable(file),
        onSuccess: (database) => Effect.provideContext(claimOf(file), database),
      }),
    );
  });
