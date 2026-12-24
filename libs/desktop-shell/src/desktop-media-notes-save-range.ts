import { Effect, Option } from "effect";
import type { Cause } from "effect";
import { AtomRegistry } from "effect/reactivity";
import type { Atom } from "effect/reactivity";

import type { Opened } from "#/media-notes/index.ts";
import { openedAtom } from "#/media/index.ts";
import { runtime } from "#/runtime.ts";
import { anchorAtom, rangeAtom } from "#/select-range/index.ts";
import type { Range } from "#/select-range/index.ts";

export type Post<Failure> = (opened: Opened, range: Range) => Effect.Effect<void, Failure>;

const savedRange = <Failure>(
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
    if (Option.contains(registry.get(rangeAtom), range)) {
      registry.set(rangeAtom, Option.none());
      registry.set(anchorAtom, Option.none());
    }
    return registry;
  });

/** @internal */
export const rangeSaveAtom = <Failure>(
  post: Post<Failure>,
): Atom.AtomResultFn<void, void, Failure | Cause.NoSuchElementError> =>
  runtime.fn(() => Effect.asVoid(savedRange(post)));
