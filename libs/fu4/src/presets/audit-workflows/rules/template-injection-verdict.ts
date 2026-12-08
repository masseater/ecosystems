import { Array as Arr, Option, pipe } from "effect";

import { capabilityOf } from "#/presets/audit-workflows/capabilities.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { Confidence, Persona, Severity } from "#/presets/audit-workflows/finding-model.ts";
import { expandsToStaticValues } from "#/presets/audit-workflows/matrix.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { asPattern, childOf, matchesPattern, singleTail } from "#/presets/expression-tree/index.ts";
import type { ContextExpr } from "#/presets/expression-tree/index.ts";

/** Severity, confidence and persona of a template injection finding for one expression. */
export type Verdict = readonly [Severity, Confidence, Persona];

/** Tells whether an expression reads a secret, which is never attacker controlled. */
const isSecret = childOf("secrets");

/** Tells whether an expression reads a workflow or action input. */
const isInput = childOf("inputs");

/** Tells whether an expression reads an environment variable. */
const isEnv = childOf("env");

/** Tells whether an expression reads the github context. */
const isGithub = childOf("github");

/** Tells whether an expression reads a matrix value. */
const isMatrix = childOf("matrix");

/**
 * Patterns of job results and step outcomes, whose values come from a fixed set and cannot inject
 * code.
 * @hime5 fu4.template-injection-verdict.safe
 */
const SAFE = Arr.map(["needs.*.result", "steps.*.outcome", "steps.*.conclusion"], matchesPattern);

/**
 * Verdict for an expression whose source cannot be analyzed, reported only as informational.
 * @hime5 fu4.template-injection-verdict.unknown
 */
const UNKNOWN: Verdict = ["informational", "low", "regular"];

/** Tells whether an expression reads a result or outcome with a fixed set of values. */
const isSafe = (context: ContextExpr): boolean =>
  pipe(
    SAFE,
    Arr.some((test) => test(context)),
  );

/** Rates an environment variable read lower when the step sets it to a static value. */
const envVerdict = (context: ContextExpr, view: StepView): Verdict => {
  if (view.envIsStatic(context)) {
    return ["low", SEVERITY.high, "pedantic"];
  }
  return ["low", SEVERITY.high, "regular"];
};

/** Rates a known attacker-controlled context by whether its value is structured or free text. */
const controlledVerdict = (capability: string): Verdict => {
  if (capability === "structured") {
    return ["medium", SEVERITY.high, "regular"];
  }
  return ["high", SEVERITY.high, "regular"];
};

/** Rates an input by what the step knows about its capability, from fixed to free text. */
const inputVerdict = (context: ContextExpr, view: StepView): Verdict =>
  pipe(
    singleTail(context),
    Option.flatMap(view.getInput),
    Option.match({
      onNone: (): Verdict => ["low", SEVERITY.low, "regular"],
      onSome: (capability): Verdict => {
        if (capability === "fixed") {
          return ["low", SEVERITY.high, "pedantic"];
        }
        if (capability === "structured") {
          return ["medium", SEVERITY.high, "regular"];
        }
        return ["high", SEVERITY.high, "regular"];
      },
    }),
  );

/** Rule that gives a verdict for an expression of one context, or none when it is harmless. */
type Judge = (context: ContextExpr, view: StepView) => Option.Option<Verdict>;

/** Reports a matrix read only when the matrix does not expand it to static values. */
const matrixVerdict: Judge = (context, view) =>
  pipe(
    view.matrix,
    Option.filter((matrix) => !expandsToStaticValues(matrix)(context)),
    Option.map((): Verdict => ["medium", SEVERITY.medium, "regular"]),
  );

/**
 * Context tests paired with the judge that rates expressions of that context, tried in order.
 * @hime5 fu4.template-injection-verdict.judges
 */
const JUDGES: readonly (readonly [(context: ContextExpr) => boolean, Judge])[] = [
  [
    (context): boolean => isSecret(context) || isSafe(context),
    (): Option.Option<Verdict> => Option.none(),
  ],
  [isInput, (context, view): Option.Option<Verdict> => Option.some(inputVerdict(context, view))],
  [isEnv, (context, view): Option.Option<Verdict> => Option.some(envVerdict(context, view))],
  [isGithub, (): Option.Option<Verdict> => Option.some(["high", "high", "regular"])],
  [isMatrix, matrixVerdict],
];

/**
 * Rates an expression of a context without a known capability with the first judge that matches it.
 */
const unknownVerdict: Judge = (context, view) =>
  pipe(
    JUDGES,
    Arr.findFirst(([matches]) => matches(context)),
    Option.match({
      onNone: () => Option.some(UNKNOWN),
      onSome: ([, judge]) => judge(context, view),
    }),
  );

/** Decides whether an expression in a step can inject code and how severe it is. */
export const classify =
  (view: StepView) =>
  (context: ContextExpr): Option.Option<Verdict> =>
    Option.match(asPattern(context), {
      onNone: () => Option.some(UNKNOWN),
      onSome: (pattern) =>
        Option.match(capabilityOf(pattern), {
          onNone: () => unknownVerdict(context, view),
          onSome: (capability) => {
            if (capability === "fixed") {
              return Option.none();
            }
            return Option.some(controlledVerdict(capability));
          },
        }),
    });
