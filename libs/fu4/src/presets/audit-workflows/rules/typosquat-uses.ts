import { Effect, Option, String as Str, pipe } from "effect";

import type { Audit, AuditContext, Drafts, Produced } from "#/presets/audit-workflows/audit.ts";
import { PERSONA, SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { Confidence, FindingDraft } from "#/presets/audit-workflows/finding-model.ts";
import {
  at,
  confidence,
  finding,
  persona,
  severity,
  tip,
} from "#/presets/audit-workflows/finding.ts";
import { firstSquat } from "#/presets/audit-workflows/typosquat.ts";
import {
  repoTargetCheck,
  reusableTargetCheck,
  stepTargetCheck,
} from "#/presets/audit-workflows/uses-targets.ts";
import type { UsesTarget } from "#/presets/audit-workflows/uses-targets.ts";
import { refSlug } from "#/presets/audit-workflows/uses.ts";
import type { RepoRef } from "#/presets/audit-workflows/uses.ts";

/**
 * Identifier and summary of the audit for references that imitate popular action repositories.
 * @hime5 fu4.typosquat-uses.meta
 */
const meta = {
  ident: "typosquat-uses",
  desc: "repository reference resembles a popular repository",
} as const;

/** A reference that resembles a popular repository, with the note describing the resemblance. */
interface Squat {
  readonly slug: string;
  readonly annotation: string;
}

/** Finds the popular repository a reference imitates, if any. */
const squat = (ref: RepoRef): Option.Option<Squat> =>
  Option.flatMap(refSlug(ref), (slug) => {
    const normalized = Str.toLowerCase(slug.full);
    return Option.map(firstSquat(normalized)(Str.toLowerCase(slug.owner)), (found) => ({
      slug: slug.full,
      annotation: `${normalized} ${found}`,
    }));
  });

/** Builds a high severity finding at a uses reference with a confidence and note. */
const base =
  (target: UsesTarget) =>
  (level: Confidence, annotation: string): FindingDraft =>
    pipe(
      finding(meta),
      severity(SEVERITY.high),
      persona(PERSONA.regular),
      confidence(level),
      at(target.grip),
      at(target.at(annotation)),
    );

/** Reports a lookalike at low confidence when no GitHub token can tell whether it exists. */
const offline = (target: UsesTarget, found: Squat): Drafts => [
  pipe(
    base(target)(SEVERITY.low, found.annotation),
    tip("run with a GitHub token to check whether this repository actually exists"),
  ),
];

/**
 * Reports a lookalike with high confidence when it resolves to a live repository, and low
 * otherwise.
 */
const checked =
  (target: UsesTarget, found: Squat) =>
  (exists: boolean): Drafts => {
    if (exists) {
      return [base(target)(SEVERITY.high, `${found.annotation} and resolves to a live repository`)];
    }
    return [base(target)(SEVERITY.low, `${found.annotation} (currently unregistered)`)];
  };

/** Looks for a lookalike reference and asks GitHub whether it exists when possible. */
const check = (target: UsesTarget, context: AuditContext): Produced =>
  Option.match(squat(target.ref), {
    onNone: (): Produced => [],
    onSome: (found) =>
      Option.match(context.github, {
        onNone: () => offline(target, found),
        onSome: (client) =>
          client.exists(found.slug).pipe(
            Effect.map(checked(target, found)),
            Effect.orElseSucceed((): Drafts => [base(target)(SEVERITY.low, found.annotation)]),
          ),
      }),
  });

/** Applies the check to the uses reference of a step. */
const step = stepTargetCheck(check);

/**
 * Audit that flags action references whose owner or name resembles a popular repository.
 * @hime5 fu4.typosquat-uses.audit
 */
export const typosquatUses: Audit = {
  ...meta,
  step,
  compositeStep: step,
  reusableJob: reusableTargetCheck(check),
  preCommitRepo: repoTargetCheck(check),
};
