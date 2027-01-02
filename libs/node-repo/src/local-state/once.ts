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
  lockOf(place).pipe(
    Effect.flatMap((claimed) => Effect.when(work, claimed)),
    Effect.scoped,
  );
