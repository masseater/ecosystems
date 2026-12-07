import { Array as Arr, Option, pipe } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import type { ControlOrigin, Usage } from "#/presets/audit-workflows/coordinate-model.ts";
import { configurable, field, usageOf } from "#/presets/audit-workflows/coordinate.ts";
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

const meta = { ident: "unsafe-checkout", desc: "unsafe Git checkout" } as const;

const ENABLES = "enables unsafe checkouts here";

const MAY_ENABLE = "may enable unsafe checkouts here";

const UNSAFE_CHECKOUT = configurable("actions/checkout")(
  field("opt-in")("allow-unsafe-pr-checkout")({ type: "boolean" })(false),
);

type Placed = readonly [
  Drafts[number]["confidence"],
  (location: SymbolicLocation) => SymbolicLocation,
];

const SINGLE = 1;

const conditionalKeys = (origin: ControlOrigin): readonly string[] => {
  if (origin.type === "with-expression") {
    return ["with"];
  }
  return ["with", "allow-unsafe-pr-checkout"];
};

const soleOrigin = (origins: readonly ControlOrigin[]): Option.Option<ControlOrigin> =>
  pipe(
    Arr.head(origins),
    Option.filter(() => origins.length === SINGLE),
  );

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
        "low",
        (location): SymbolicLocation =>
          pipe(location, primary, withKeys(...conditionalKeys(origin)), annotated(MAY_ENABLE)),
      ]),
    );
  }
  return Option.none();
};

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
        severity("high"),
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

export const dangerousCheckout: Audit = {
  ...meta,
  step: checkoutFindings,
  compositeStep: checkoutFindings,
};
