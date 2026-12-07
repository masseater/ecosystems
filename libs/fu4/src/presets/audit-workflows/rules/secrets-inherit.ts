import { Option, pipe } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withinText, withKeys } from "#/presets/audit-workflows/location.ts";
import { jobLocation } from "#/presets/audit-workflows/workflow.ts";

const meta = {
  ident: "secrets-inherit",
  desc: "secrets unconditionally inherited by called workflow",
} as const;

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
        confidence("high"),
        severity("medium"),
      ),
    ];
  },
};
