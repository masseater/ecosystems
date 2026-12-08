import { Array as Arr, Option, pipe } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import { PERSONA, SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import {
  at,
  atPath,
  confidence,
  finding,
  persona,
  severity,
} from "#/presets/audit-workflows/finding.ts";
import type { NormalJob, ReusableJob } from "#/presets/audit-workflows/input-model.ts";
import { annotated, primary } from "#/presets/audit-workflows/location.ts";
import { stepView, stepsOf } from "#/presets/audit-workflows/workflow-steps.ts";
import {
  DANGEROUS_TRIGGERS,
  effectiveCacheMode,
  jobLocationWithGrip,
  triggerAt,
} from "#/presets/audit-workflows/workflow.ts";

import { cacheAware, meta } from "./cache-poisoning-locations.ts";
import { scenarioOf } from "./cache-poisoning-scenario.ts";

/** Finds where a job enables cache writes, if its effective cache mode can write. */
const writesCache = (job: NormalJob | ReusableJob): Option.Option<SymbolicLocation> => {
  const cache = effectiveCacheMode(job);
  if (cache.mode !== "write" && cache.mode !== "write-only") {
    return Option.none();
  }
  return cache.location;
};

/**
 * Reports a job that can write to the cache while its workflow runs on a trigger external actors
 * control.
 */
const dangerousWrite = (job: NormalJob | ReusableJob): Drafts => {
  const trigger = pipe(
    DANGEROUS_TRIGGERS,
    Arr.findFirst((event) => triggerAt(event)(job.workflow)),
  );
  const cache = writesCache(job);
  if (Option.isNone(trigger) || Option.isNone(cache)) {
    return [];
  }
  const jobAt = annotated("this job can write to the cache")(jobLocationWithGrip(job));
  return [
    pipe(
      finding(meta),
      confidence(SEVERITY.high),
      severity(SEVERITY.high),
      persona(PERSONA.regular),
      at(jobAt),
      at(annotated("trigger provides elevated access to external actors")(trigger.value)),
      atPath(cache.value, primary, annotated("cache writes enabled here")),
    ),
  ];
};

/**
 * Reports cache-using steps of a job when the job matches a publishing scenario a poisoned cache
 * could tamper with.
 */
const scenarioFindings = (job: NormalJob): Drafts => {
  const steps = pipe(stepsOf(job), Arr.map(stepView));
  return Option.match(scenarioOf(job)(steps), {
    onNone: () => [],
    onSome: (scenario) =>
      pipe(
        steps,
        Arr.flatMap((step) => cacheAware(job.workflow)(scenario)(step)),
      ),
  });
};

/**
 * Audit reporting jobs whose cache could be poisoned by untrusted triggers or reused in release
 * builds.
 * @hime5 fu4.cache-poisoning.audit
 */
export const cachePoisoning: Audit = {
  ...meta,
  normalJob: (job) => {
    const dangerous = dangerousWrite(job);
    if (effectiveCacheMode(job).mode === "none") {
      return dangerous;
    }
    return [...dangerous, ...scenarioFindings(job)];
  },
  reusableJob: dangerousWrite,
};
