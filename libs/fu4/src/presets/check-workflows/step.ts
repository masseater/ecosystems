import { Option, pipe } from "effect";

import type { ExecAction, ExecRun, Step } from "#/presets/workflow/index.ts";

/**
 * Gives the shell command a workflow step executes, when the step runs a script rather than an
 * action.
 */
export const runOf = (step: Step): Option.Option<ExecRun> =>
  pipe(
    Option.fromNullishOr(step.exec),
    Option.flatMap((exec) => {
      if (exec.type === "run") {
        return Option.some(exec);
      }
      return Option.none();
    }),
  );

/**
 * Gives the action reference a workflow step calls, when the step uses an action rather than a
 * script.
 */
export const actionOf = (step: Step): Option.Option<ExecAction> =>
  pipe(
    Option.fromNullishOr(step.exec),
    Option.flatMap((exec) => {
      if (exec.type === "action") {
        return Option.some(exec);
      }
      return Option.none();
    }),
  );
