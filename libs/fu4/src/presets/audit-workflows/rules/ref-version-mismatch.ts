import { Option } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { unlessLocked } from "#/presets/audit-workflows/lock.ts";
import { onlineCheck } from "#/presets/audit-workflows/online.ts";
import { reusableTargetCheck, stepTargetCheck } from "#/presets/audit-workflows/uses-targets.ts";
import { commitRef, refSlug } from "#/presets/audit-workflows/uses.ts";

import { audited, meta } from "./ref-version-mismatch-drafts.ts";
import { commentState } from "./ref-version-mismatch-parts.ts";

const check = onlineCheck((target) =>
  Option.all([refSlug(target.ref), commitRef(target.ref), commentState(target)]),
)(({ client, found: [slug, commit, state], target }) =>
  audited({ target, client, slug: slug.full, commit })(state),
);

const steps = stepTargetCheck(check);

/** @hime5 fu4.ref-version-mismatch.audit Audit reporting hash-pinned actions whose version comment is missing or names a different commit. */
export const refVersionMismatch: Audit = {
  ...meta,
  step: unlessLocked(steps),
  compositeStep: steps,
  reusableJob: reusableTargetCheck(check),
};
