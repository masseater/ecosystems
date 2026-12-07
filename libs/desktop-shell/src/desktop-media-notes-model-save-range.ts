import { Effect, Option } from "effect";
import type { Cause } from "effect";
import { AtomRegistry } from "effect/reactivity";

import type { Opened } from "#/media-notes/index.ts";
import { openedAtom } from "#/media/index.ts";
import { anchorAtom, rangeAtom } from "#/select-range/index.ts";
import type { Range } from "#/select-range/index.ts";

/** Sends a selected range of the opened media to the notes backend. */
export type Post<Failure> = (opened: Opened, range: Range) => Effect.Effect<void, Failure>;

/**
 * Posts the current selection for the opened media and clears the selection afterwards.
 * @internal
 */
export const savedRange = <Failure>(
  post: Post<Failure>,
): Effect.Effect<
  AtomRegistry.AtomRegistry,
  Failure | Cause.NoSuchElementError,
  AtomRegistry.AtomRegistry
> =>
  Effect.gen(function* saving() {
    const registry = yield* AtomRegistry.AtomRegistry;
    const opened = yield* Effect.fromOption(registry.get(openedAtom));
    const range = yield* Effect.fromOption(registry.get(rangeAtom));
    yield* post(opened, range);
    registry.set(rangeAtom, Option.none());
    registry.set(anchorAtom, Option.none());
    return registry;
  });
