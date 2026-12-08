import { Option, Result, pipe } from "effect";

import type {
  ControlEvaluation,
  ControlExpr,
  Coordinate,
  FieldType,
  Toggle,
  Usage,
} from "#/presets/audit-workflows/coordinate-model.ts";
import { isRepositoryBody } from "#/presets/audit-workflows/step.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";

import { evaluateControl } from "./control.ts";
import { concretize, withKeys } from "./location.ts";
import { parsePattern, patternMatches, usesRef } from "./uses.ts";
import type { UsesPattern } from "./uses.ts";
import { parseVersion } from "./version.ts";

/** Parses an action reference pattern written in a rule, failing loudly on a typo. */
const pattern = (text: string): UsesPattern => Result.getOrThrow(parsePattern(text));

/** Describes an action that always uses a cache. */
export const fixed = (text: string): Coordinate => ({ type: "fixed", pattern: pattern(text) });

/** Describes an action whose caching depends on how its inputs and version are set. */
export const configurable =
  (text: string) =>
  (control: ControlExpr): Coordinate => ({
    type: "configurable",
    pattern: pattern(text),
    control,
  });

/**
 * Condition on one input of an action, with its kind and whether its default already satisfies it.
 */
export const field =
  (toggle: Toggle) =>
  (name: string) =>
  (fieldType: FieldType) =>
  (satisfiedByDefault: boolean): ControlExpr => ({
    type: "field",
    toggle,
    field: name,
    fieldType,
    satisfiedByDefault,
  });

/** Condition met only when every given condition is met. */
export const all = (...exprs: readonly ControlExpr[]): ControlExpr => ({ type: "all", exprs });

/** Condition met when at least one given condition is met. */
export const any = (...exprs: readonly ControlExpr[]): ControlExpr => ({ type: "any", exprs });

/** Condition met when the given condition is not. */
export const not = (expr: ControlExpr): ControlExpr => ({ type: "not", expr });

/** Condition met when the referenced action version is older than the given one. */
export const lessThan = (raw: string): ControlExpr => ({
  type: "version-less-than",
  version: Option.getOrThrow(parseVersion(raw)),
});

/** Turns the evaluation of a control condition into enabled or conditional usage, or none. */
const usageFrom = (result: ControlEvaluation): Option.Option<Usage> => {
  if (result.verdict === "satisfied") {
    return Option.some({ type: "enabled", origins: result.origins });
  }
  if (result.verdict === "conditional") {
    return Option.some({ type: "conditional", origins: result.origins });
  }
  return Option.none();
};

/** Finds how a step that references a matching action uses a cache, if at all. */
export const usageOf =
  (coordinate: Coordinate) =>
  (step: StepView): Option.Option<Usage> => {
    const { body } = step;
    if (!isRepositoryBody(body)) {
      return Option.none();
    }
    const { uses } = body;
    if (!patternMatches(coordinate.pattern)(usesRef(uses))) {
      return Option.none();
    }
    const located = Result.getSuccess(concretize(step.document)(withKeys("uses")(step.location)));
    return pipe(
      located,
      Option.flatMap((location): Option.Option<Usage> => {
        if (coordinate.type === "fixed") {
          return Option.some({ type: "always" });
        }
        if (body.with.type === "expr") {
          return Option.some({ type: "conditional", origins: [{ type: "with-expression" }] });
        }
        const subject = { uses, comments: location.concrete.comments, inputs: body.with.value };
        return usageFrom(evaluateControl(subject)(coordinate.control));
      }),
    );
  };
