import { String as Str, pipe } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import type { Uses } from "#/presets/audit-workflows/common-model.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import { at, atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withinText, withKeys } from "#/presets/audit-workflows/location.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { jobLocation, jobLocationWithGrip } from "#/presets/audit-workflows/workflow.ts";

/**
 * Identifier and summary of the audit recommending GitHub's `$/` syntax for actions in the same
 * repository.
 * @hime5 fu4.self-repository.meta
 */
const meta = {
  ident: "self-repository",
  desc: "use GitHub's dedicated self-repository syntax",
} as const;

/**
 * Low-severity finding for a local `./` reference that should use the `$/` self-repository form.
 */
const check = (location: SymbolicLocation, grip: SymbolicLocation, uses: Uses): Drafts => {
  if (uses.type !== "local" || Str.startsWith("$")(uses.raw)) {
    return [];
  }
  return [
    pipe(
      finding(meta),
      severity(SEVERITY.low),
      confidence(SEVERITY.high),
      at(grip),
      atPath(
        location,
        withKeys("uses"),
        withinText(uses.raw),
        annotated("use '$/...' instead of './...'"),
        primary,
      ),
    ),
  ];
};

/** Applies the self-repository check to a step that uses an action. */
const step = (view: StepView): Drafts => {
  if (view.body.type !== "uses") {
    return [];
  }
  return check(view.location, view.locationWithGrip, view.body.uses);
};

/**
 * Audit that flags `./` references to local actions and workflows that GitHub's `$/` syntax
 * expresses more precisely.
 * @hime5 fu4.self-repository.audit
 */
export const selfRepository: Audit = {
  ...meta,
  reusableJob: (job) => check(jobLocation(job), jobLocationWithGrip(job), job.model.uses),
  step,
  compositeStep: step,
};
