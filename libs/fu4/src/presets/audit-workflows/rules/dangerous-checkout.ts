import { Array as Arr, Option, pipe } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import type { ControlOrigin, Usage } from "#/presets/audit-workflows/coordinate-model.ts";
import { configurable, field, usageOf } from "#/presets/audit-workflows/coordinate.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import { at, atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import {
  annotated,
  hidden,
  primary,
  withinText,
  withKeys,
} from "#/presets/audit-workflows/location.ts";
import { isRepositoryBody } from "#/presets/audit-workflows/step.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";

/**
 * Identifier and summary of the audit that flags actions/checkout steps opting into checking out
 * untrusted pull request code.
 * @hime5 fu4.dangerous-checkout.meta
 */
const meta = { ident: "unsafe-checkout", desc: "unsafe Git checkout" } as const;

/**
 * Annotation placed on an input that definitely turns on unsafe pull request checkouts.
 * @hime5 fu4.dangerous-checkout.enables-annotation
 */
const ENABLES = "enables unsafe checkouts here";

/**
 * Annotation placed on an expression-driven input that might turn on unsafe pull request checkouts.
 * @hime5 fu4.dangerous-checkout.may-enable-annotation
 */
const MAY_ENABLE = "may enable unsafe checkouts here";

/**
 * Coordinate of the actions/checkout input that opts into checking out pull request code, off
 * unless set.
 * @hime5 fu4.dangerous-checkout.unsafe-checkout-input
 */
const UNSAFE_CHECKOUT = configurable("actions/checkout")(
  field("opt-in")("allow-unsafe-pr-checkout")({ type: "boolean" })(false),
);

/** Confidence of an unsafe checkout together with how to mark where it is enabled. */
type Placed = readonly [
  Drafts[number]["confidence"],
  (location: SymbolicLocation) => SymbolicLocation,
];

/**
 * Origin count at which a conditional opt-in has one clear source worth pointing at.
 * @hime5 fu4.dangerous-checkout.single-origin
 */
const SINGLE = 1;

/**
 * Picks the keys to point at for a conditional opt-in, the whole with block when an expression
 * supplies it.
 */
const conditionalKeys = (origin: ControlOrigin): readonly string[] => {
  if (origin.type === "with-expression") {
    return ["with"];
  }
  return ["with", "allow-unsafe-pr-checkout"];
};

/** Gives the origin of a conditional opt-in only when there is exactly one. */
const soleOrigin = (origins: readonly ControlOrigin[]): Option.Option<ControlOrigin> =>
  pipe(
    Arr.head(origins),
    Option.filter(() => origins.length === SINGLE),
  );

/**
 * Turns how a checkout uses the opt-in into a confidence and a location marker, or nothing when
 * unused.
 */
const placedOf = (usage: Usage): Option.Option<Placed> => {
  if (usage.type === "enabled") {
    return Option.some([
      "high",
      (location): SymbolicLocation =>
        pipe(location, primary, withKeys("with", "allow-unsafe-pr-checkout"), annotated(ENABLES)),
    ]);
  }
  if (usage.type === "conditional") {
    return pipe(
      soleOrigin(usage.origins),
      Option.map((origin): Placed => [
        SEVERITY.low,
        (location): SymbolicLocation =>
          pipe(location, primary, withKeys(...conditionalKeys(origin)), annotated(MAY_ENABLE)),
      ]),
    );
  }
  return Option.none();
};

/** Reports a repository checkout step that enables or may enable unsafe pull request checkouts. */
const checkoutFindings = (step: StepView): Drafts => {
  const { body } = step;
  if (!isRepositoryBody(body)) {
    return [];
  }
  return pipe(
    usageOf(UNSAFE_CHECKOUT)(step),
    Option.flatMap(placedOf),
    Option.map(([level, place]) =>
      pipe(
        finding(meta),
        severity(SEVERITY.high),
        confidence(level),
        at(hidden(step.location)),
        atPath(
          step.location,
          withKeys("uses"),
          withinText(body.uses.raw),
          annotated("this checkout"),
        ),
        at(place(step.location)),
      ),
    ),
    Option.toArray,
  );
};

/**
 * Audit reporting checkout steps that opt into fetching untrusted pull request code.
 * @hime5 fu4.dangerous-checkout.audit
 */
export const dangerousCheckout: Audit = {
  ...meta,
  step: checkoutFindings,
  compositeStep: checkoutFindings,
};
