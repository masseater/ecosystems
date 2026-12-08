import { Option, pipe } from "effect";

import type { Audit, AuditContext, Drafts } from "#/presets/audit-workflows/audit.ts";
import type { Uses } from "#/presets/audit-workflows/common-model.ts";
import { policyFor } from "#/presets/audit-workflows/config.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import { at, atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import {
  annotated,
  hidden,
  primary,
  withinText,
  withKeys,
} from "#/presets/audit-workflows/location.ts";
import { unlessLocked } from "#/presets/audit-workflows/lock.ts";
import { displayPattern, isUnhashed, isUnpinned } from "#/presets/audit-workflows/uses.ts";
import { jobLocation } from "#/presets/audit-workflows/workflow.ts";

/**
 * Identifier and summary of the audit for action references not pinned as policy requires.
 * @hime5 fu4.unpinned-uses.meta
 */
const meta = { ident: "unpinned-uses", desc: "unpinned action reference" } as const;

/**
 * Explains how a reference breaks the ref-pin or hash-pin policy that applies to it, if it does.
 */
const annotationOf = (uses: Uses, context: AuditContext): Option.Option<string> => {
  if (uses.type !== "repository") {
    return Option.none();
  }
  const [pattern, policy] = policyFor(context.config.unpinnedUses)(uses);
  const described = pipe(
    pattern,
    Option.filter((each) => each.type !== "any"),
    Option.match({ onNone: () => "blanket", onSome: displayPattern }),
  );
  if (policy === "ref-pin") {
    return Option.liftPredicate(
      `action is not pinned to a ref or hash (required by ${described} policy)`,
      () => isUnpinned(uses),
    );
  }
  if (policy === "hash-pin") {
    return Option.liftPredicate(
      `action is not pinned to a hash (required by ${described} policy)`,
      () => isUnhashed(uses),
    );
  }
  return Option.none();
};

/** Reports a uses reference that breaks its pinning policy. */
const check = (uses: Uses, location: SymbolicLocation, context: AuditContext): Drafts =>
  pipe(
    annotationOf(uses, context),
    Option.map((annotation) =>
      pipe(
        finding(meta),
        confidence(SEVERITY.high),
        severity(SEVERITY.high),
        at(hidden(location)),
        atPath(location, primary, withKeys("uses"), withinText(uses.raw), annotated(annotation)),
      ),
    ),
    Option.toArray,
  );

/** Applies the check to a step that uses an action. */
const compositeStep: NonNullable<Audit["compositeStep"]> = (view, context) => {
  if (view.body.type === "uses") {
    return check(view.body.uses, view.location, context);
  }
  return [];
};

/**
 * Audit that flags action references not pinned to a ref or hash as the configured policy demands.
 * @hime5 fu4.unpinned-uses.audit
 */
export const unpinnedUses: Audit = {
  ...meta,
  step: unlessLocked(compositeStep),
  compositeStep,
  reusableJob: (job, context) => check(job.model.uses, jobLocation(job), context),
};
