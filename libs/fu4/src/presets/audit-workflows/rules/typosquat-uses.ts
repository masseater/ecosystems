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

/** @hime5 fu4.typosquat-uses.meta Identifier and summary of the audit for references that imitate popular action repositories. */
const meta = {
  ident: "typosquat-uses",
  desc: "repository reference resembles a popular repository",
} as const;

interface Squat {
  readonly slug: string;
  readonly annotation: string;
}

const squat = (ref: RepoRef): Option.Option<Squat> =>
  Option.flatMap(refSlug(ref), (slug) => {
    const normalized = Str.toLowerCase(slug.full);
    return Option.map(firstSquat(normalized)(Str.toLowerCase(slug.owner)), (found) => ({
      slug: slug.full,
      annotation: `${normalized} ${found}`,
    }));
  });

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

const offline = (target: UsesTarget, found: Squat): Drafts => [
  pipe(
    base(target)(SEVERITY.low, found.annotation),
    tip("run with a GitHub token to check whether this repository actually exists"),
  ),
];

const checked =
  (target: UsesTarget, found: Squat) =>
  (exists: boolean): Drafts => {
    if (exists) {
      return [base(target)(SEVERITY.high, `${found.annotation} and resolves to a live repository`)];
    }
    return [base(target)(SEVERITY.low, `${found.annotation} (currently unregistered)`)];
  };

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

const step = stepTargetCheck(check);

/** @hime5 fu4.typosquat-uses.audit Audit that flags action references whose owner or name resembles a popular repository. */
export const typosquatUses: Audit = {
  ...meta,
  step,
  compositeStep: step,
  reusableJob: reusableTargetCheck(check),
  preCommitRepo: repoTargetCheck(check),
};
