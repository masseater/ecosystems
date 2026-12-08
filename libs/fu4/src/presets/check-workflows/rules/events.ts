import { Function as Fn, Match } from "effect";

import {
  checkCallDefaults,
  checkDispatch,
  checkSchedule,
  checkWebhook,
} from "#/presets/check-workflows/events/index.ts";
import { NOOP, eachEvent, workflowRule } from "#/presets/check-workflows/workflow-rule.ts";
import type { Fail, Visitor } from "#/presets/check-workflows/workflow-rule.ts";
import type { Event } from "#/presets/workflow/index.ts";

const checkEvent = (fail: Fail): ((event: Event) => void) =>
  Match.type<Event>().pipe(
    Match.discriminatorsExhaustive("type")({
      schedule: checkSchedule(fail),
      workflow_dispatch: checkDispatch(fail),
      workflow_call: checkCallDefaults(fail),
      webhook: checkWebhook(fail),
      repository_dispatch: Fn.constVoid,
      image_version: Fn.constVoid,
    }),
  );

/** @hime5 fu4.check-events.rule Actionlint check that reports invalid triggers, filters, schedules and inputs in the on section. */
export const events = workflowRule({
  description: "Reports invalid triggers, filters, schedules and inputs in the on section",
  docs: "https://github.com/rhysd/actionlint/blob/main/docs/checks.md#check-unknown-webhook-event-and-activity-types",
  visitor: (fail): Visitor => ({
    ...NOOP,
    workflowPre: eachEvent(checkEvent(fail)),
  }),
});
