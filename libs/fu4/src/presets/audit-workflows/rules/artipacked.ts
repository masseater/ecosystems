import { Array as Arr, Effect, Option, Order, pipe } from "effect";

import { compositeSteps } from "#/presets/audit-workflows/action.ts";
import type { Audit, AuditContext, Drafts, Produced } from "#/presets/audit-workflows/audit.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { Severity } from "#/presets/audit-workflows/finding-model.ts";
import {
  at,
  atPath,
  confidence,
  finding,
  persona,
  severity,
} from "#/presets/audit-workflows/finding.ts";
import { annotated, primary } from "#/presets/audit-workflows/location.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { stepView, stepsOf } from "#/presets/audit-workflows/workflow-steps.ts";

import { resolving } from "./artipacked-online.ts";
import { checkoutOf, isVulnerableUpload } from "./artipacked-steps.ts";
import type { Checkout } from "./artipacked-steps.ts";

/**
 * Identifier and summary of the audit for checkout credentials persisted where an artifact upload
 * can leak them.
 * @hime5 fu4.artipacked.meta
 */
const meta = {
  ident: "artipacked",
  desc: "credential persistence through GitHub Actions artifacts",
} as const;

/**
 * How serious a persisted checkout credential is, lower for newer checkout versions and when
 * nothing is uploaded.
 */
const severityOf = (modern: Option.Option<boolean>, noUploads: boolean): Severity => {
  if (Option.contains(modern, true)) {
    if (noUploads) {
      return "low";
    }
    return "medium";
  }
  if (noUploads) {
    return "medium";
  }
  return "high";
};

/** Tells whether one step comes before another in the order of a job. */
const before = (left: readonly number[], right: readonly number[]): boolean =>
  Order.isLessThan(Arr.makeOrder(Order.Number))(left, right);

/**
 * Builds findings for checkouts that keep credentials, pairing each with later vulnerable uploads
 * when there are any.
 */
const drafted =
  (steps: readonly StepView[]) =>
  (checkouts: readonly Checkout[]): Drafts => {
    const uploads = pipe(steps, Arr.filter(isVulnerableUpload));
    if (Arr.isReadonlyArrayEmpty(uploads)) {
      return pipe(
        checkouts,
        Arr.map((checkout) =>
          pipe(
            finding(meta),
            severity(severityOf(checkout.modern, true)),
            confidence(SEVERITY.low),
            persona(checkout.persona),
            atPath(
              checkout.step.location,
              primary,
              annotated("does not set persist-credentials: false"),
            ),
          ),
        ),
      );
    }
    return pipe(
      checkouts,
      Arr.flatMap((checkout) =>
        pipe(
          uploads,
          Arr.filter((upload) => before(checkout.step.order, upload.order)),
          Arr.map((upload) =>
            pipe(
              finding(meta),
              severity(severityOf(checkout.modern, false)),
              confidence(SEVERITY.high),
              persona(checkout.persona),
              atPath(
                checkout.step.location,
                primary,
                annotated("does not set persist-credentials: false"),
              ),
              at(annotated("may leak the credentials persisted above")(upload.location)),
            ),
          ),
        ),
      ),
    );
  };

/**
 * Finds the checkouts of a list of steps and drafts their findings, resolving checkout versions
 * online when it can.
 */
const process = (steps: readonly StepView[], context: AuditContext): Produced => {
  const checkouts = pipe(steps, Arr.flatMap(checkoutOf));
  const draft = drafted(steps);
  return Option.match(resolving(context)(checkouts), {
    onNone: () => draft(checkouts),
    onSome: Effect.map(draft),
  });
};

/**
 * Audit that flags checkouts persisting git credentials that a later artifact upload could publish.
 * @hime5 fu4.artipacked.audit
 */
export const artipacked: Audit = {
  ...meta,
  action: (action, context) =>
    process(
      Option.getOrElse(compositeSteps(action), () => []),
      context,
    ),
  normalJob: (job, context) => process(Arr.map(stepsOf(job), stepView), context),
};
