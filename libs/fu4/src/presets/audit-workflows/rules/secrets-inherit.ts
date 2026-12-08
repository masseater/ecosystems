import { Option, pipe } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import { atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withinText, withKeys } from "#/presets/audit-workflows/location.ts";
import { jobLocation } from "#/presets/audit-workflows/workflow.ts";

/**
 * Identifier and summary of the audit for reusable workflow calls that pass every secret along.
 * @hime5 fu4.secrets-inherit.meta
 */
const meta = {
  ident: "secrets-inherit",
  desc: "secrets unconditionally inherited by called workflow",
} as const;

/**
 * Audit that flags reusable workflow jobs with `secrets: inherit`, which hands the callee every
 * parent secret.
 * @hime5 fu4.secrets-inherit.audit
 */
export const secretsInherit: Audit = {
  ...meta,
  reusableJob: (job) => {
    if (!Option.exists(job.model.secrets, (secrets) => secrets.type === "inherit")) {
      return [];
    }
    return [
      pipe(
        finding(meta),
        atPath(
          jobLocation(job),
          primary,
          withKeys("uses"),
          withinText(job.model.uses.raw),
          annotated("this reusable workflow"),
        ),
        atPath(jobLocation(job), withKeys("secrets"), annotated("inherits all parent secrets")),
        confidence(SEVERITY.high),
        severity(SEVERITY.medium),
      ),
    ];
  },
};
