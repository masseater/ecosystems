import { Array as Arr, Option, pipe } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { literalItems } from "#/presets/audit-workflows/common.ts";
import { extracted } from "#/presets/audit-workflows/expressions.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { FindingDraft, SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import { at, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withKeys } from "#/presets/audit-workflows/location.ts";
import type { Container } from "#/presets/audit-workflows/workflow-model.ts";
import { jobLocation, normalJobsOf } from "#/presets/audit-workflows/workflow.ts";

/**
 * Name and summary of the audit for container passwords written in a workflow.
 * @hime5 fu4.hardcoded-container-credentials.meta
 */
const meta = {
  ident: "hardcoded-container-credentials",
  desc: "hardcoded credential in GitHub Actions container configurations",
} as const;

/**
 * Tells whether a container's password is written in plain text rather than taken from a secret.
 */
const hardcoded = (container: Container): boolean =>
  container.type === "container" &&
  pipe(
    container.credentials,
    Option.flatMap((credentials) => credentials.password),
    Option.exists((password) => !extracted(password).fenced),
  );

/** Builds a high severity finding at a location. */
const draft = (location: SymbolicLocation): FindingDraft =>
  pipe(finding(meta), severity(SEVERITY.high), confidence(SEVERITY.high), at(location));

/**
 * Audit that flags job and service containers whose registry password is written into the workflow.
 * @hime5 fu4.hardcoded-container-credentials.audit
 */
export const hardcodedContainerCredentials: Audit = {
  ...meta,
  workflow: (workflow) =>
    Arr.flatMap(normalJobsOf(workflow), (job) => {
      const base = primary(jobLocation(job));
      const own = pipe(
        Option.toArray(job.model.container),
        Arr.filter(hardcoded),
        Arr.map(() =>
          draft(
            annotated("container registry password is hard-coded")(
              withKeys("container", "credentials")(base),
            ),
          ),
        ),
      );
      const services = pipe(
        literalItems(job.model.services),
        Arr.filter(([, container]) => hardcoded(container)),
        Arr.map(([service]) =>
          draft(
            annotated(`service ${service}: container registry password is hard-coded`)(
              withKeys("services", service, "credentials")(base),
            ),
          ),
        ),
      );
      return [...own, ...services];
    }),
};
