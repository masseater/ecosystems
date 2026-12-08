import { Array as Arr, Option, pipe } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import type { EnvValue, LoE } from "#/presets/audit-workflows/common-model.ts";
import { csharpBool } from "#/presets/audit-workflows/env.ts";
import { PERSONA, SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import {
  atPath,
  confidence,
  finding,
  persona,
  severity,
} from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withKeys } from "#/presets/audit-workflows/location.ts";
import { stepLocation, stepsOf } from "#/presets/audit-workflows/workflow-steps.ts";
import { jobLocation, normalJobsOf, workflowLocation } from "#/presets/audit-workflows/workflow.ts";

/** @hime5 fu4.insecure-commands.meta Identifier and summary of the audit for workflows that turn insecure workflow commands back on. */
const meta = {
  ident: "insecure-commands",
  desc: "execution of insecure workflow commands is enabled",
} as const;

const check = (env: LoE<ReadonlyMap<string, EnvValue>>, location: SymbolicLocation): Drafts => {
  if (env.type === "expr") {
    return [
      pipe(
        finding(meta),
        confidence(SEVERITY.low),
        severity(SEVERITY.high),
        persona(PERSONA.auditor),
        atPath(
          location,
          primary,
          withKeys("env"),
          annotated("non-static environment may contain ACTIONS_ALLOW_UNSECURE_COMMANDS"),
        ),
      ),
    ];
  }
  if (
    !Option.exists(
      Option.fromNullishOr(env.value.get("ACTIONS_ALLOW_UNSECURE_COMMANDS")),
      csharpBool,
    )
  ) {
    return [];
  }
  return [
    pipe(
      finding(meta),
      confidence(SEVERITY.high),
      severity(SEVERITY.high),
      atPath(location, primary, withKeys("env"), annotated("insecure commands enabled here")),
    ),
  ];
};

/** @hime5 fu4.insecure-commands.audit Audit that flags workflows, jobs and run steps that re-enable the deprecated set-env and add-path commands. */
export const insecureCommands: Audit = {
  ...meta,
  workflow: (workflow) => [
    ...check(workflow.model.env, workflowLocation(workflow)),
    ...Arr.flatMap(normalJobsOf(workflow), (job) => [
      ...check(job.model.env, jobLocation(job)),
      ...pipe(
        stepsOf(job),
        Arr.filter((step) => step.model.body.type === "run"),
        Arr.flatMap((step) => check(step.model.env, stepLocation(step))),
      ),
    ]),
  ],
  compositeStep: (step) => {
    if (step.body.type === "run") {
      return check(step.env, step.location);
    }
    return [];
  },
};
