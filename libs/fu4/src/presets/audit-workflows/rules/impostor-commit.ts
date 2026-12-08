import { Effect, Option, pipe } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { FindingDraft, SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import { at, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { isImpostor } from "#/presets/audit-workflows/impostor.ts";
import { annotated, primary, withinText, withKeys } from "#/presets/audit-workflows/location.ts";
import { unlessLocked } from "#/presets/audit-workflows/lock.ts";
import { draftsIf, onlineCheck } from "#/presets/audit-workflows/online.ts";
import {
  repoTargetCheck,
  reusableTargetCheck,
  stepTargetCheck,
} from "#/presets/audit-workflows/uses-targets.ts";
import type { UsesTarget } from "#/presets/audit-workflows/uses-targets.ts";
import { commitRef, refSlug } from "#/presets/audit-workflows/uses.ts";

/**
 * Identifier and summary of the audit for pinned commits that do not belong to the referenced
 * repository.
 * @hime5 fu4.impostor-commit.meta
 */
const meta = {
  ident: "impostor-commit",
  desc: "commit with no history in referenced repository",
} as const;

/**
 * Label placed on a reference whose commit is not part of the named repository's history.
 * @hime5 fu4.impostor-commit.annotation
 */
const ANNOTATION = "uses a commit that doesn't belong to the specified org/repo";

/**
 * Location the finding points at: the `rev` of a pre-commit repository or the reference inside
 * `uses`.
 */
const flagged = (target: UsesTarget): SymbolicLocation => {
  if (target.kind === "repo") {
    return pipe(target.location, withKeys("rev"), annotated(ANNOTATION), primary);
  }
  return pipe(
    target.location,
    withKeys("uses"),
    withinText(target.raw),
    primary,
    annotated(ANNOTATION),
  );
};

/** High-severity finding at a reference whose commit turned out to be an impostor. */
const draft = (target: UsesTarget): FindingDraft =>
  pipe(
    finding(meta),
    severity(SEVERITY.high),
    confidence(SEVERITY.high),
    at(target.grip),
    at(flagged(target)),
  );

/**
 * Online check that asks GitHub whether a commit-pinned reference really belongs to its repository.
 */
const check = onlineCheck((target) => Option.all([refSlug(target.ref), commitRef(target.ref)]))(
  ({ client, found: [slug, sha], target }) =>
    Effect.map(isImpostor(client)(slug.full)(sha), draftsIf(draft(target))),
);

/** Applies the impostor check to the reference of one workflow or composite step. */
const step = stepTargetCheck(check);

/**
 * Audit that flags actions, reusable workflows and pre-commit hooks pinned to a commit from a fork
 * rather than the named repository.
 * @hime5 fu4.impostor-commit.audit
 */
export const impostorCommit: Audit = {
  ...meta,
  step: unlessLocked(step),
  compositeStep: step,
  reusableJob: reusableTargetCheck(check),
  preCommitRepo: repoTargetCheck(check),
};
