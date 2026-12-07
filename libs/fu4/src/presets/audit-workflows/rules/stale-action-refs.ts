import { Effect, Option, pipe } from "effect";

import type { Audit, AuditContext, Produced } from "#/presets/audit-workflows/audit.ts";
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

const meta = {
  ident: "stale-action-refs",
  desc: "commit hash does not point to a Git tag",
} as const;

const draft = (target: UsesTarget): FindingDraft =>
  pipe(
    finding(meta),
    confidence("high"),
    severity("low"),
    persona("pedantic"),
    at(hidden(target.location)),
    atPath(target.location, primary, withKeys("uses"), withinText(target.raw)),
  );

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

const step = stepTargetCheck(check);

export const staleActionRefs: Audit = {
  ...meta,
  step,
  compositeStep: step,
  reusableJob: reusableTargetCheck(check),
};
