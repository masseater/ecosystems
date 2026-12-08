import { Array as Arr, Option, pipe } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import { PERSONA, SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import {
  at,
  atPath,
  confidence,
  finding,
  persona,
  severity,
  tip,
} from "#/presets/audit-workflows/finding.ts";
import { primary } from "#/presets/audit-workflows/location.ts";
import {
  jobLocationWithGrip,
  normalJobsOf,
  workflowLocation,
} from "#/presets/audit-workflows/workflow.ts";

/**
 * Identifier and summary of the pedantic audit that flags workflows and jobs lacking a
 * human-readable title.
 * @hime5 fu4.anonymous-definition.meta
 */
const meta = {
  ident: "anonymous-definition",
  desc: "workflow or action definition without a name",
} as const;

/**
 * Audit reporting workflows and normal jobs without a name key, suggesting one for readability.
 * @hime5 fu4.anonymous-definition.audit
 */
export const anonymousDefinition: Audit = {
  ...meta,
  workflow: (workflow) => {
    const workflowAt = primary(workflowLocation(workflow));
    const named: Drafts = Option.match(workflow.model.name, {
      onSome: () => [],
      onNone: () => [
        pipe(
          finding(meta),
          severity(SEVERITY.low),
          confidence(SEVERITY.high),
          persona(PERSONA.pedantic),
          at(workflowAt),
          tip("use 'name: ...' to give this workflow a name"),
        ),
      ],
    });
    const jobs = pipe(
      normalJobsOf(workflow),
      Arr.filter((job) => Option.isNone(job.model.name)),
      Arr.map((job) =>
        pipe(
          finding(meta),
          severity(SEVERITY.informational),
          confidence(SEVERITY.high),
          persona(PERSONA.pedantic),
          atPath(jobLocationWithGrip(job), primary),
          tip("use 'name: ...' to give this job a name"),
        ),
      ),
    );
    return [...named, ...jobs];
  },
};
