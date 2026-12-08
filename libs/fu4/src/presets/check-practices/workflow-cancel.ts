import { Array as Arr, Option, pipe } from "effect";

import { NOOP, workflowRule } from "#/presets/check-workflows/index.ts";
import type { Visitor } from "#/presets/check-workflows/index.ts";
import type { Event } from "#/presets/workflow/index.ts";

/**
 * Webhook event name that starts a workflow on every push, whose runs a newer push must not cancel.
 * @hime5 fu4.workflow-cancel.push-event
 */
const PUSH = "push";

/**
 * Rule reporting cancel-in-progress on a push-triggered workflow, because a newer push would stop a
 * running deploy halfway.
 * @internal
 * @hime5 fu4.workflow-cancel.rule
 */
export const workflowCancel = workflowRule({
  description:
    "Reports cancel-in-progress on the concurrency of a workflow that a push starts, because a newer push then stops a deploy that is running and leaves it half done",
  docs: "https://docs.github.com/en/actions/using-jobs/using-concurrency",
  visitor: (fail): Visitor => ({
    ...NOOP,
    workflowPre: (workflow): void => {
      const pushed = pipe(
        Option.fromNullishOr(workflow.on),
        Option.getOrElse((): readonly Event[] => []),
        Arr.some((event) => event.type === "webhook" && event.hook.value === PUSH),
      );
      const cancels = pipe(
        Option.fromNullishOr(workflow.concurrency),
        Option.flatMap(({ cancelInProgress }) => Option.fromNullishOr(cancelInProgress)),
        Option.filter(({ value }) => pushed && value),
        Option.toArray,
      );
      for (const found of cancels) {
        fail(
          found,
          "cancels in progress for the whole workflow that a push starts. A newer push then stops a deploy that is running and leaves it half done. Put `cancel-in-progress: true` on the `concurrency` of the jobs that a later push redoes, and leave the deploy and release jobs on the default.",
        );
      }
    },
  }),
});
