import { Effect } from "effect";

/** @hime5 node-repo.process-state.failed-exit-code */
const FAILED_EXIT_CODE = 1;

export const setExitCode = (failed: boolean): Effect.Effect<void> =>
  Effect.when(
    Effect.sync(() => {
      process.exitCode = FAILED_EXIT_CODE;
    }),
    Effect.succeed(failed),
  ).pipe(Effect.asVoid);
