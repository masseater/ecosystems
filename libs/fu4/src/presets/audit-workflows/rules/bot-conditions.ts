import { Array as Arr, Boolean as Bool, Option, pipe } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import type { If } from "#/presets/audit-workflows/common-model.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { SymbolicLocation, Confidence } from "#/presets/audit-workflows/finding-model.ts";
import { at, atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withinText, withKeys } from "#/presets/audit-workflows/location.ts";
import { conditionsOf, stepLocation, stepView } from "#/presets/audit-workflows/workflow-steps.ts";
import { jobLocation, jobLocationWithGrip } from "#/presets/audit-workflows/workflow.ts";

import { spoofsIn } from "./bot-conditions-walk.ts";
import type { Spoof } from "./bot-conditions-walk.ts";

/**
 * Identifier and summary of the audit for conditions that trust the actor name to tell a bot apart.
 * @hime5 fu4.bot-conditions.meta
 */
const meta = { ident: "bot-conditions", desc: "spoofable bot actor check" } as const;

/** One finding being built. */
type Draft = Drafts[number];

/** An if condition with the job or step it guards and where the condition is written. */
type Condition = readonly [If, SymbolicLocation, SymbolicLocation];

/** Rates a spoofable check higher when it alone decides the condition. */
const confidenceOf = (dominating: boolean): Exclude<Confidence, "low"> =>
  Bool.match(dominating, { onTrue: () => "high", onFalse: () => "medium" });

/** Underlines the spoofable part of a condition's text. */
const spoofedAt =
  (ifLocation: SymbolicLocation) =>
  (raw: string): ((draft: Draft) => Draft) =>
    atPath(ifLocation, primary, withinText(raw), annotated("actor context may be spoofable"));

/** Builds a high severity finding for one spoofable actor check. */
const draftOf =
  (parent: SymbolicLocation, ifLocation: SymbolicLocation) =>
  ({ raw, dominating }: Spoof): Draft =>
    pipe(
      finding(meta),
      severity(SEVERITY.high),
      confidence(confidenceOf(dominating)),
      at(parent),
      spoofedAt(ifLocation)(raw),
    );

/** Finds the spoofable actor checks in one condition. */
const conditionDrafts = ([condition, parent, ifLocation]: Condition): Drafts => {
  if (condition.type !== "expr") {
    return [];
  }
  return Arr.map(spoofsIn(condition.raw), draftOf(parent, ifLocation));
};

/** Finds the spoofable actor checks in every condition given. */
const process = (conditions: readonly Condition[]): Drafts =>
  pipe(conditions, Arr.flatMap(conditionDrafts));

/**
 * Audit that flags job and step conditions comparing github.actor with a bot name, which anyone can
 * match by naming an account that way.
 * @hime5 fu4.bot-conditions.audit
 */
export const botConditions: Audit = {
  ...meta,
  normalJob: (job) =>
    process(
      conditionsOf(
        job,
        (condition) =>
          [condition, jobLocationWithGrip(job), withKeys("if")(jobLocation(job))] as const,
        (condition, step) =>
          [condition, stepView(step).locationWithGrip, withKeys("if")(stepLocation(step))] as const,
      ),
    ),
  reusableJob: (job) =>
    job.model.if.pipe(
      Option.toArray,
      Arr.map(
        (condition) =>
          [condition, jobLocationWithGrip(job), withKeys("if")(jobLocation(job))] as const,
      ),
      process,
    ),
};
