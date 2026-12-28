import { Semaphore } from "effect";
import type { Effect } from "effect";

/** @hime5 pnpm-files.one-change-at-a-time.changes-at-once */
const CHANGES_AT_ONCE = 1;

/** @hime5 pnpm-files.one-change-at-a-time.turn */
const turn = Semaphore.makeUnsafe(CHANGES_AT_ONCE);

/** @internal */
export const oneChangeAtATime = <Value, Failure, Services>(
  change: Effect.Effect<Value, Failure, Services>,
): Effect.Effect<Value, Failure, Services> => turn.withPermit(change);
