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

/**
 * Identifier and summary of the audit for actions and reusable workflows taken from archived
 * repositories.
 * @hime5 fu4.archived-uses.meta
 */
const meta = {
  ident: "archived-uses",
  desc: "action or reusable workflow from archived repository",
} as const;

/**
 * Lowercase owner/repo names of archived repositories, from zizmor's data.
 * @hime5 fu4.archived-uses.archived-repositories
 */
const ARCHIVED: ReadonlySet<string> = new Set(archived);

/** Tells whether a reference points into a repository that zizmor lists as archived. */
const isArchived = (ref: RepoRef): boolean =>
  Option.exists(refSlug(ref), (slug) =>
    ARCHIVED.has(`${Str.toLowerCase(slug.owner)}/${Str.toLowerCase(slug.repo)}`),
  );

/**
 * Medium-severity finding for a reference into an archived repository, which no longer receives
 * fixes.
 */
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

/** Applies the archived-repository check to the reference of one workflow or composite step. */
const step = stepTargetCheck(check);

/**
 * Audit that flags dependencies on archived repositories in steps, reusable jobs and pre-commit
 * hooks.
 * @hime5 fu4.archived-uses.audit
 */
export const archivedUses: Audit = {
  ...meta,
  step,
  compositeStep: step,
  reusableJob: reusableTargetCheck(check),
  preCommitRepo: repoTargetCheck(check),
};
