import { Effect } from "effect";
import type { FileSystem, Option, Path, PlatformError } from "effect";

import { lockOf } from "./lock.ts";
import type { Place } from "./place.ts";

/** @stability experimental */
export const once = <Value, Failure, Requirements>(
  place: Place,
  work: Effect.Effect<Value, Failure, Requirements>,
): Effect.Effect<
  Option.Option<Value>,
  Failure | PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path | Requirements
> =>
  Effect.gen(function* locked() {
    const claimed = yield* lockOf(place);
    return yield* Effect.when(work, claimed);
  }).pipe(Effect.scoped);
