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

/** @hime5 fu4.impostor-commit.meta Identifier and summary of the audit for pinned commits that do not belong to the referenced repository. */
const meta = {
  ident: "impostor-commit",
  desc: "commit with no history in referenced repository",
} as const;

/** @hime5 fu4.impostor-commit.annotation Label placed on a reference whose commit is not part of the named repository's history. */
const ANNOTATION = "uses a commit that doesn't belong to the specified org/repo";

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

const draft = (target: UsesTarget): FindingDraft =>
  pipe(
    finding(meta),
    severity(SEVERITY.high),
    confidence(SEVERITY.high),
    at(target.grip),
    at(flagged(target)),
  );

const check = onlineCheck((target) => Option.all([refSlug(target.ref), commitRef(target.ref)]))(
  ({ client, found: [slug, sha], target }) =>
    Effect.map(isImpostor(client)(slug.full)(sha), draftsIf(draft(target))),
);

const step = stepTargetCheck(check);

/** @hime5 fu4.impostor-commit.audit Audit that flags actions, reusable workflows and pre-commit hooks pinned to a commit from a fork rather than the named repository. */
export const impostorCommit: Audit = {
  ...meta,
  step: unlessLocked(step),
  compositeStep: step,
  reusableJob: reusableTargetCheck(check),
  preCommitRepo: repoTargetCheck(check),
};
