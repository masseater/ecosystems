import { Array as Arr, Option, pipe } from "effect";

import { capabilityOf } from "#/presets/audit-workflows/capabilities.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type { Confidence, Persona, Severity } from "#/presets/audit-workflows/finding-model.ts";
import { expandsToStaticValues } from "#/presets/audit-workflows/matrix.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { asPattern, childOf, matchesPattern, singleTail } from "#/presets/expression-tree/index.ts";
import type { ContextExpr } from "#/presets/expression-tree/index.ts";

export type Verdict = readonly [Severity, Confidence, Persona];

const isSecret = childOf("secrets");

const isInput = childOf("inputs");

const isEnv = childOf("env");

const isGithub = childOf("github");

const isMatrix = childOf("matrix");

/** @hime5 fu4.template-injection-verdict.safe Patterns of job results and step outcomes, whose values come from a fixed set and cannot inject code. */
const SAFE = Arr.map(["needs.*.result", "steps.*.outcome", "steps.*.conclusion"], matchesPattern);

/** @hime5 fu4.template-injection-verdict.unknown Verdict for an expression whose source cannot be analyzed, reported only as informational. */
const UNKNOWN: Verdict = ["informational", "low", "regular"];

const isSafe = (context: ContextExpr): boolean =>
  pipe(
    SAFE,
    Arr.some((test) => test(context)),
  );

const envVerdict = (context: ContextExpr, view: StepView): Verdict => {
  if (view.envIsStatic(context)) {
    return ["low", SEVERITY.high, "pedantic"];
  }
  return ["low", SEVERITY.high, "regular"];
};

const controlledVerdict = (capability: string): Verdict => {
  if (capability === "structured") {
    return ["medium", SEVERITY.high, "regular"];
  }
  return ["high", SEVERITY.high, "regular"];
};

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

type Judge = (context: ContextExpr, view: StepView) => Option.Option<Verdict>;

const matrixVerdict: Judge = (context, view) =>
  pipe(
    view.matrix,
    Option.filter((matrix) => !expandsToStaticValues(matrix)(context)),
    Option.map((): Verdict => ["medium", SEVERITY.medium, "regular"]),
  );

/** @hime5 fu4.template-injection-verdict.judges Context tests paired with the judge that rates expressions of that context, tried in order. */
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

const unknownVerdict: Judge = (context, view) =>
  pipe(
    JUDGES,
    Arr.findFirst(([matches]) => matches(context)),
    Option.match({
      onNone: () => Option.some(UNKNOWN),
      onSome: ([, judge]) => judge(context, view),
    }),
  );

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
