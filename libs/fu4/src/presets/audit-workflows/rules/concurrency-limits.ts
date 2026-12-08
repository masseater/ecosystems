import { Array as Arr, Option, pipe } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { PERSONA, SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { FindingDraft, SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import { at, confidence, finding, persona, severity } from "#/presets/audit-workflows/finding.ts";
import type { AuditMeta } from "#/presets/audit-workflows/finding.ts";
import type { WorkflowInput } from "#/presets/audit-workflows/input-model.ts";
import { annotated, primary, withKeys } from "#/presets/audit-workflows/location.ts";
import {
  isReusableOnly,
  jobLocation,
  jobLocationWithGrip,
  normalJobsOf,
  workflowLocation,
} from "#/presets/audit-workflows/workflow.ts";

/**
 * Identifier and summary of the audit for workflows that can pile up concurrent runs.
 * @hime5 fu4.concurrency-limits.meta
 */
const meta: AuditMeta = {
  ident: "concurrency-limits",
  desc: "insufficient job-level concurrency limits",
};

/** Builds a pedantic low severity finding at a location. */
const base = (location: SymbolicLocation): FindingDraft =>
  pipe(
    finding(meta),
    confidence(SEVERITY.high),
    severity(SEVERITY.low),
    persona(PERSONA.pedantic),
    at(location),
  );

/**
 * Reports a workflow without a concurrency setting, pointing at the jobs that set one without
 * cancelling.
 */
const missing = (
  workflow: WorkflowInput,
  related: readonly SymbolicLocation[],
): readonly FindingDraft[] => {
  if (Arr.isReadonlyArrayEmpty(related)) {
    return [];
  }
  const location = pipe(
    workflowLocation(workflow),
    primary,
    withKeys("on"),
    annotated("workflow is missing concurrency setting"),
  );
  return [at(...related)(base(location))];
};

/**
 * Audit that flags workflows lacking a concurrency group that cancels runs in progress.
 * @hime5 fu4.concurrency-limits.audit
 */
export const concurrencyLimits: Audit = {
  ...meta,
  workflow: (workflow) => {
    if (isReusableOnly(workflow)) {
      return [];
    }
    return Option.match(workflow.model.concurrency, {
      onSome: (concurrency) => {
        if (concurrency.type === "rich") {
          return [];
        }
        return [
          base(
            pipe(
              workflowLocation(workflow),
              primary,
              withKeys("concurrency"),
              annotated("workflow concurrency is missing cancel-in-progress"),
            ),
          ),
        ];
      },
      onNone: () => {
        const jobs = normalJobsOf(workflow);
        const bare = pipe(
          jobs,
          Arr.filter((job) => Option.exists(job.model.concurrency, (each) => each.type === "bare")),
          Arr.map((job) =>
            annotated("job concurrency is missing cancel-in-progress")(
              withKeys("concurrency")(jobLocation(job)),
            ),
          ),
        );
        const absent = pipe(
          jobs,
          Arr.filter((job) => Option.isNone(job.model.concurrency)),
          Arr.map((job) =>
            annotated("job affected by missing workflow concurrency")(jobLocationWithGrip(job)),
          ),
        );
        return [...missing(workflow, bare), ...missing(workflow, absent)];
      },
    });
  },
};
