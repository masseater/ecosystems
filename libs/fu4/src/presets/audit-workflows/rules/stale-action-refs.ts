import { Effect, Option, pipe } from "effect";

import type { Audit, AuditContext, Produced } from "#/presets/audit-workflows/audit.ts";
import { PERSONA, SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { FindingDraft } from "#/presets/audit-workflows/finding-model.ts";
import {
  at,
  atPath,
  confidence,
  finding,
  persona,
  severity,
} from "#/presets/audit-workflows/finding.ts";
import { longestTag } from "#/presets/audit-workflows/github-refs.ts";
import { hidden, primary, withinText, withKeys } from "#/presets/audit-workflows/location.ts";
import { draftsIf, withGitHub } from "#/presets/audit-workflows/online.ts";
import { reusableTargetCheck, stepTargetCheck } from "#/presets/audit-workflows/uses-targets.ts";
import type { UsesTarget } from "#/presets/audit-workflows/uses-targets.ts";
import { commitRef } from "#/presets/audit-workflows/uses.ts";

/**
 * Identifier and summary of the audit for actions pinned to a commit no tag points at.
 * @hime5 fu4.stale-action-refs.meta
 */
const meta = {
  ident: "stale-action-refs",
  desc: "commit hash does not point to a Git tag",
} as const;

/** Builds a pedantic low severity finding at a uses reference. */
const draft = (target: UsesTarget): FindingDraft =>
  pipe(
    finding(meta),
    confidence(SEVERITY.high),
    severity(SEVERITY.low),
    persona(PERSONA.pedantic),
    at(hidden(target.location)),
    atPath(target.location, primary, withKeys("uses"), withinText(target.raw)),
  );

/** Asks GitHub whether a commit-pinned reference has a tag, and reports it when none does. */
const check = (target: UsesTarget, context: AuditContext): Produced =>
  Option.match(commitRef(target.ref), {
    onNone: (): Produced => [],
    onSome: (commit) =>
      withGitHub(context)((client) =>
        Effect.map(longestTag(client)(target.ref)(commit), (tag) =>
          draftsIf(draft(target))(Option.isNone(tag)),
        ),
      ),
  });

/** Applies the check to the uses reference of a step. */
const step = stepTargetCheck(check);

/**
 * Audit that flags action references pinned to commits that no released tag marks.
 * @hime5 fu4.stale-action-refs.audit
 */
export const staleActionRefs: Audit = {
  ...meta,
  step,
  compositeStep: step,
  reusableJob: reusableTargetCheck(check),
};
