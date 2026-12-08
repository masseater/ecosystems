import { Array as Arr, Effect, Option, pipe } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { FindingDraft, SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import { at, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import type { NamedRef } from "#/presets/audit-workflows/github.ts";
import { annotated, primary, withinText, withKeys } from "#/presets/audit-workflows/location.ts";
import { unlessLocked } from "#/presets/audit-workflows/lock.ts";
import { draftsIf, onlineCheck } from "#/presets/audit-workflows/online.ts";
import {
  repoTargetCheck,
  reusableTargetCheck,
  stepTargetCheck,
} from "#/presets/audit-workflows/uses-targets.ts";
import type { UsesTarget } from "#/presets/audit-workflows/uses-targets.ts";
import { refSlug, symbolicRef } from "#/presets/audit-workflows/uses.ts";

/** @hime5 fu4.ref-confusion.meta Identifier and summary of the audit that flags action references whose name exists as both a branch and a tag. */
const meta = {
  ident: "ref-confusion",
  desc: "git ref for action with ambiguous ref type",
} as const;

/** @hime5 fu4.ref-confusion.annotation Annotation explaining that the referenced name resolves in both the branch and tag namespaces. */
const ANNOTATION = "uses a ref that's provided by both the branch and tag namespaces";

const locations = (target: UsesTarget): readonly SymbolicLocation[] => {
  if (target.kind === "repo") {
    return [
      pipe(target.location, withKeys("repo"), withinText(target.repo), annotated("this repo")),
      pipe(
        target.location,
        primary,
        withKeys("rev"),
        withinText(target.raw),
        annotated(ANNOTATION),
      ),
    ];
  }
  if (target.kind === "reusable") {
    return [pipe(target.location, primary, annotated(ANNOTATION))];
  }
  return [pipe(target.location, primary, withKeys("uses"), annotated(ANNOTATION))];
};

const draft = (target: UsesTarget): FindingDraft =>
  pipe(
    finding(meta),
    severity(SEVERITY.medium),
    confidence(SEVERITY.high),
    at(...locations(target)),
  );

const named =
  (name: string) =>
  (refs: readonly NamedRef[]): boolean =>
    pipe(
      refs,
      Arr.some((ref) => ref.name === name),
    );

const check = onlineCheck((target) => Option.all([refSlug(target.ref), symbolicRef(target.ref)]))(
  ({ client, found: [slug, name], target }) =>
    Effect.map(client.refs(slug.full), ({ branches, tags }) =>
      draftsIf(draft(target))(named(name)(branches) && named(name)(tags)),
    ),
);

const step = stepTargetCheck(check);

/** @hime5 fu4.ref-confusion.audit Audit reporting uses references that could resolve to a branch or a tag of the same name. */
export const refConfusion: Audit = {
  ...meta,
  step: unlessLocked(step),
  compositeStep: step,
  reusableJob: reusableTargetCheck(check),
  preCommitRepo: repoTargetCheck(check),
};
