import { Effect, FileSystem, Path, Predicate, Schedule } from "effect";
import type { PlatformError, Scope } from "effect";

import { lockOf } from "./lock.ts";
import { placeOf } from "./place.ts";
import type { Place } from "./place.ts";

/** @hime5 node-repo.local-state.directory.retry-every */
const RETRY_EVERY = "200 millis";

/** @hime5 node-repo.local-state.directory.services */
type Services = FileSystem.FileSystem | Path.Path;

type Fill<Failure, Requirements> = (into: string) => Effect.Effect<unknown, Failure, Requirements>;

/** @hime5 node-repo.local-state.directory.until-held */
const UNTIL_HELD = {
  schedule: Schedule.spaced(RETRY_EVERY),
  until: (held: boolean): boolean => held,
};

const claimedBy = (
  place: Place,
): Effect.Effect<void, never, FileSystem.FileSystem | Path.Path | Scope.Scope> =>
  lockOf(place).pipe(Effect.flatMap(Effect.repeat(UNTIL_HELD)), Effect.asVoid);

const filledOnce = <Failure, Requirements>(
  place: Place,
  target: string,
  fill: Fill<Failure, Requirements>,
): Effect.Effect<void, Failure | PlatformError.PlatformError, Requirements | Services> =>
  Effect.gen(function* fillOnce() {
    const fs = yield* FileSystem.FileSystem;
    yield* claimedBy(place);
    if (yield* fs.exists(target)) {
      return;
    }
    const path = yield* Path.Path;
    const staging = yield* fs.makeTempDirectoryScoped({
      directory: path.dirname(target),
      prefix: `${path.basename(target)}-`,
    });
    const content = path.join(staging, path.basename(target));
    yield* fs.makeDirectory(content);
    yield* fill(content);
    yield* fs.rename(content, target);
  }).pipe(Effect.scoped);

/** @stability experimental */
export const localDirectory = <Failure = never, Requirements = never>({
  fill,
  ...place
}: Place & Readonly<{ fill?: Fill<Failure, Requirements> | undefined }>): Effect.Effect<
  string,
  Failure | PlatformError.PlatformError,
  Requirements | Services
> =>
  Effect.gen(function* directory() {
    const fs = yield* FileSystem.FileSystem;
    const target = yield* placeOf(place);
    if (Predicate.isUndefined(fill)) {
      yield* fs.makeDirectory(target, { recursive: true });
    } else if (!(yield* fs.exists(target))) {
      yield* filledOnce(place, target, fill);
    }
    return target;
  });
