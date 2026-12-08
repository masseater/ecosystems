import { Option, String as Str } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import { PERSONA, SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import {
  at,
  confidence,
  persona,
  severity,
  singleDraft,
} from "#/presets/audit-workflows/finding.ts";
import {
  repoTargetCheck,
  reusableTargetCheck,
  stepTargetCheck,
} from "#/presets/audit-workflows/uses-targets.ts";
import type { UsesTarget } from "#/presets/audit-workflows/uses-targets.ts";
import { refSlug } from "#/presets/audit-workflows/uses.ts";
import type { RepoRef } from "#/presets/audit-workflows/uses.ts";
import archived from "#/presets/upstream/zizmor/archived-repos.json" with { type: "json" };

/** @hime5 fu4.archived-uses.meta Identifier and summary of the audit for actions and reusable workflows taken from archived repositories. */
const meta = {
  ident: "archived-uses",
  desc: "action or reusable workflow from archived repository",
} as const;

/** @hime5 fu4.archived-uses.archived-repositories Lowercase owner/repo names of archived repositories, from zizmor's data. */
const ARCHIVED: ReadonlySet<string> = new Set(archived);

const isArchived = (ref: RepoRef): boolean =>
  Option.exists(refSlug(ref), (slug) =>
    ARCHIVED.has(`${Str.toLowerCase(slug.owner)}/${Str.toLowerCase(slug.repo)}`),
  );

const check = (target: UsesTarget): Drafts => {
  if (!isArchived(target.ref)) {
    return [];
  }
  return singleDraft(
    meta,
    confidence(SEVERITY.high),
    severity(SEVERITY.medium),
    persona(PERSONA.regular),
    at(target.grip),
    at(target.at("repository is archived")),
  );
};

const step = stepTargetCheck(check);

/** @hime5 fu4.archived-uses.audit Audit that flags dependencies on archived repositories in steps, reusable jobs and pre-commit hooks. */
export const archivedUses: Audit = {
  ...meta,
  step,
  compositeStep: step,
  reusableJob: reusableTargetCheck(check),
  preCommitRepo: repoTargetCheck(check),
};
