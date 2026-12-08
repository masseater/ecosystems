import { Array as Arr, Result, pipe } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import type { Permissions } from "#/presets/audit-workflows/common-model.ts";
import { PERSONA, SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import { at, confidence, finding, persona, severity } from "#/presets/audit-workflows/finding.ts";
import {
  annotated,
  concretize,
  isMeaningful,
  primary,
  withKeys,
} from "#/presets/audit-workflows/location.ts";
import { jobLocation, jobsOf, workflowLocation } from "#/presets/audit-workflows/workflow.ts";
import type { Document } from "#/presets/yamlpath/index.ts";

/**
 * Identifier and summary reported with findings about permission grants that lack an explanatory
 * comment.
 * @hime5 fu4.undocumented-permissions.meta
 */
const meta = {
  ident: "undocumented-permissions",
  desc: "permissions without explanatory comments",
} as const;

/** Tells whether a permission entry carries a meaningful comment. */
const documented =
  (document: Document) =>
  (location: SymbolicLocation): boolean =>
    pipe(
      concretize(document)(location),
      Result.map((found) => pipe(found.concrete.comments, Arr.some(isMeaningful))),
      Result.getOrElse(() => false),
    );

/**
 * Count of an empty permission map, which needs no comments.
 * @hime5 fu4.undocumented-permissions.none
 */
const NONE = 0;

/**
 * Reports granted permissions other than read on contents that lack a comment, as one pedantic
 * finding.
 */
const check = (
  document: Document,
  permissions: Permissions,
  location: SymbolicLocation,
): Drafts => {
  if (permissions.type !== "explicit" || permissions.permissions.size === NONE) {
    return [];
  }
  const base = primary(location);
  const undocumented = pipe(
    [...permissions.permissions],
    Arr.filter(([, permission]) => permission !== "none"),
    Arr.filter(([name, permission]) => !(name === "contents" && permission === "read")),
    Arr.map(([name]) => withKeys("permissions", name)(base)),
    Arr.filter((each) => !documented(document)(each)),
    Arr.map(annotated("needs an explanatory comment")),
  );
  if (Arr.isReadonlyArrayEmpty(undocumented)) {
    return [];
  }
  return [
    pipe(
      finding(meta),
      severity(SEVERITY.low),
      confidence(SEVERITY.high),
      persona(PERSONA.pedantic),
      at(...undocumented),
    ),
  ];
};

/**
 * Audit that asks for a comment on every permission a workflow or job grants.
 * @hime5 fu4.undocumented-permissions.audit
 */
export const undocumentedPermissions: Audit = {
  ...meta,
  workflow: (workflow) => [
    ...check(workflow.document, workflow.model.permissions, workflowLocation(workflow)),
    ...Arr.flatMap(jobsOf(workflow), (job) =>
      check(workflow.document, job.job.model.permissions, jobLocation(job.job)),
    ),
  ],
};
