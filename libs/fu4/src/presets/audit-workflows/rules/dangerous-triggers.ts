import { Array as Arr, Option, pipe } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { fixed, usageOf } from "#/presets/audit-workflows/coordinate.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import { at, atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import type { Job, WorkflowInput } from "#/presets/audit-workflows/input-model.ts";
import { annotated, hidden, primary, withKeys } from "#/presets/audit-workflows/location.ts";
import { stepView, stepsOf } from "#/presets/audit-workflows/workflow-steps.ts";
import {
  DANGEROUS_TRIGGERS,
  jobsOf,
  triggerAt,
  workflowLocation,
} from "#/presets/audit-workflows/workflow.ts";

/** @hime5 fu4.dangerous-triggers.meta Identifier and summary of the audit for workflow triggers that run with privileges on untrusted input. */
const meta = {
  ident: "dangerous-triggers",
  desc: "use of fundamentally insecure workflow trigger",
} as const;

/** @hime5 fu4.dangerous-triggers.labeler Reference to actions/labeler, the one action that makes pull_request_target acceptable on its own. */
const LABELER = fixed("actions/labeler");

const onlyOne = <Value>(items: readonly Value[]): Option.Option<Value> =>
  Arr.match(items, {
    onEmpty: () => Option.none(),
    onNonEmpty: ([first, ...rest]) =>
      Option.liftPredicate(first, () => Arr.isReadonlyArrayEmpty(rest)),
  });

const isNormal = (job: Job): job is Extract<Job, { readonly type: "normal" }> =>
  job.type === "normal";

const isLabelerOnly = (workflow: WorkflowInput): boolean =>
  pipe(
    onlyOne(jobsOf(workflow)),
    Option.filter(isNormal),
    Option.flatMap((job) => onlyOne(stepsOf(job.job))),
    Option.exists((step) => Option.isSome(usageOf(LABELER)(stepView(step)))),
  );

/** @hime5 fu4.dangerous-triggers.audit Audit that flags workflows triggered by pull_request_target or workflow_run, which are almost always used insecurely. */
export const dangerousTriggers: Audit = {
  ...meta,
  workflow: (workflow) => {
    const on = withKeys("on")(workflowLocation(workflow));
    return pipe(
      DANGEROUS_TRIGGERS,
      Arr.filter((event) => event !== "pull_request_target" || !isLabelerOnly(workflow)),
      Arr.flatMap((event) =>
        triggerAt(event)(workflow).pipe(
          Option.toArray,
          Arr.map((location) =>
            pipe(
              finding(meta),
              confidence(SEVERITY.medium),
              severity(SEVERITY.high),
              at(hidden(on)),
              atPath(location, primary, annotated(`${event} is almost always used insecurely`)),
            ),
          ),
        ),
      ),
    );
  },
};
