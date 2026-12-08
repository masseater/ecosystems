import { Array as Arr, Option, pipe } from "effect";

import type { ActionStepModel } from "#/presets/audit-workflows/action-model.ts";
import type { If } from "#/presets/audit-workflows/common-model.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import type { ActionInput } from "#/presets/audit-workflows/input-model.ts";
import type { StepBodyCommon, StepView } from "#/presets/audit-workflows/step.ts";
import type { ContextExpr } from "#/presets/expression-tree/index.ts";

import { keepsRunning } from "./conditions.ts";
import { envIsStatic } from "./expressions.ts";
import { annotated, rootLocation, withKeys } from "./location.ts";

/** Root of an action file, where findings in it are anchored. */
export const actionLocation = (_action: ActionInput): SymbolicLocation =>
  rootLocation("this action");

/** Points at the runs section of a Docker action. */
export const dockerLocation = (action: ActionInput): SymbolicLocation =>
  withKeys("runs")(annotated("this Docker action")(actionLocation(action)));

/** Points at one step of a composite action. */
const compositeLocation = (action: ActionInput, index: number): SymbolicLocation =>
  withKeys("runs", "steps", index)(annotated("this step")(actionLocation(action)));

/** Reduces a composite step body to the uses or run fields every audit reads. */
const bodyOf = (model: ActionStepModel): StepBodyCommon => {
  if (model.body.type === "uses") {
    return model.body;
  }
  return { type: "run", run: model.body.run };
};

/**
 * Narrows a composite step location to its name, or its id, so a finding underlines something
 * short.
 */
const gripOf = (location: SymbolicLocation, model: ActionStepModel): SymbolicLocation => {
  if (Option.isSome(model.name)) {
    return withKeys("name")(location);
  }
  if (Option.isSome(model.id)) {
    return withKeys("id")(location);
  }
  return location;
};

/** Shell a composite run step declares as a literal, with where it is written. */
const shellOf = (
  location: SymbolicLocation,
  model: ActionStepModel,
): Option.Option<readonly [string, SymbolicLocation]> => {
  if (model.body.type !== "run" || model.body.shell.type !== "literal") {
    return Option.none();
  }
  return Option.some([
    model.body.shell.value,
    annotated("shell defined here")(withKeys("shell")(location)),
  ] as const);
};

/** Presents a composite action step in the shape the audits share with workflow steps. */
const compositeView = (action: ActionInput, model: ActionStepModel, index: number): StepView => {
  const location = compositeLocation(action, index);
  return {
    kind: "composite",
    input: action,
    document: action.document,
    order: [index],
    name: model.name,
    id: model.id,
    if: model.if,
    env: model.env,
    body: bodyOf(model),
    location,
    locationWithGrip: gripOf(location, model),
    matrix: Option.none(),
    envIsStatic: (context: ContextExpr) => envIsStatic(context)([model.env]),
    shell: () => shellOf(location, model),
    getInput: (name: string) =>
      Option.liftPredicate("arbitrary" as const, () => action.model.inputs.includes(name)),
    job: Option.none(),
    action: Option.some(action),
    index,
  };
};

/** Lists the runnable steps of a composite action, or nothing for other kinds of action. */
export const compositeSteps = (action: ActionInput): Option.Option<readonly StepView[]> => {
  const { runs } = action.model;
  if (runs.type !== "composite") {
    return Option.none();
  }
  return Option.some(
    pipe(
      runs.steps,
      Arr.flatMap((model, index) => {
        if (keepsRunning(model.if)) {
          return [compositeView(action, model, index)];
        }
        return [];
      }),
    ),
  );
};

/** Lists the if conditions of a composite action's steps with where each is written. */
export const actionConditions = (
  action: ActionInput,
): readonly (readonly [If, SymbolicLocation])[] =>
  Arr.flatMap(
    Option.getOrElse(compositeSteps(action), () => []),
    (step) =>
      step.if.pipe(
        Option.toArray,
        Arr.map((condition) => [condition, step.location] as const),
      ),
  );
