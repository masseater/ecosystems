import { Context, Effect } from "effect";

/** @internal */
export const runNow = Effect.runSyncWith(Context.empty());
