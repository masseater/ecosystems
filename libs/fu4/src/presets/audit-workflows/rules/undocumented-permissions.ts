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

/** @hime5 fu4.undocumented-permissions.meta Identifier and summary reported with findings about permission grants that lack an explanatory comment. */
const meta = {
  ident: "undocumented-permissions",
  desc: "permissions without explanatory comments",
} as const;

const documented =
  (document: Document) =>
  (location: SymbolicLocation): boolean =>
    pipe(
      concretize(document)(location),
      Result.map((found) => pipe(found.concrete.comments, Arr.some(isMeaningful))),
      Result.getOrElse(() => false),
    );

/** @hime5 fu4.undocumented-permissions.none Count of an empty permission map, which needs no comments. */
const NONE = 0;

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

/** @hime5 fu4.undocumented-permissions.audit Audit that asks for a comment on every permission a workflow or job grants. */
export const undocumentedPermissions: Audit = {
  ...meta,
  workflow: (workflow) => [
    ...check(workflow.document, workflow.model.permissions, workflowLocation(workflow)),
    ...Arr.flatMap(jobsOf(workflow), (job) =>
      check(workflow.document, job.job.model.permissions, jobLocation(job.job)),
    ),
  ],
};
