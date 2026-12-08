import { Array as Arr, Option, pipe } from "effect";

import { actionConditions } from "#/presets/audit-workflows/action.ts";
import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import type { If } from "#/presets/audit-workflows/common-model.ts";
import { extractFenced } from "#/presets/audit-workflows/expressions.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import { at, atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { annotated, hidden, primary, withKeys } from "#/presets/audit-workflows/location.ts";
import { jobConditions } from "#/presets/audit-workflows/workflow-steps.ts";
import { jobLocation } from "#/presets/audit-workflows/workflow.ts";

/**
 * Identifier and summary of the audit for if conditions that are always true.
 * @hime5 fu4.unsound-condition.meta
 */
const meta = { ident: "unsound-condition", desc: "unsound conditional expression" } as const;

/**
 * Offset in a condition where the expression template is looked for.
 * @hime5 fu4.unsound-condition.start
 */
const START = 0;

/**
 * Tells whether a condition has text outside its template, which makes it a non-empty string and so
 * always true.
 */
const isUnsound = (condition: If): boolean =>
  condition.type === "expr" &&
  Option.exists(
    extractFenced(condition.raw)(START),
    (found) => condition.raw.length > found.expr.raw.length,
  );

/** Reports every unsound condition given. */
const process = (conditions: readonly (readonly [If, SymbolicLocation])[]): Drafts =>
  pipe(
    conditions,
    Arr.filter(([condition]) => isUnsound(condition)),
    Arr.map(([, location]) =>
      pipe(
        finding(meta),
        severity(SEVERITY.high),
        confidence(SEVERITY.high),
        at(hidden(location)),
        atPath(location, withKeys("if"), primary, annotated("condition always evaluates to true")),
      ),
    ),
  );

/**
 * Audit that flags job, step and action conditions mixing a template with other text, which always
 * pass.
 * @hime5 fu4.unsound-condition.audit
 */
export const unsoundCondition: Audit = {
  ...meta,
  normalJob: (job) => process(jobConditions(job)),
  reusableJob: (job) =>
    job.model.if.pipe(
      Option.toArray,
      Arr.map((condition) => [condition, jobLocation(job)] as const),
      process,
    ),
  action: (action) => process(actionConditions(action)),
};
