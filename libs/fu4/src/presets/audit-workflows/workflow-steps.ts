import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { If, LoE } from "#/presets/audit-workflows/common-model.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import type { NormalJob, Step } from "#/presets/audit-workflows/input-model.ts";
import type { StepBodyCommon, StepView } from "#/presets/audit-workflows/step.ts";
import type { Defaults, StepModel } from "#/presets/audit-workflows/workflow-model.ts";

import { keepsRunning } from "./conditions.ts";
import { envIsStatic } from "./expressions.ts";
import { annotated, withKeys } from "./location.ts";
import { jobLocation, matrixOf, workflowInput, workflowLocation } from "./workflow.ts";

/**
 * Second sort key of a step outside a parallel group, so it orders before the steps of a group at
 * the same index.
 * @hime5 fu4.workflow-steps.not-parallel
 */
const NOT_PARALLEL = -1;

/** Maps a GitHub-hosted runner label to the shell its run steps use when none is set. */
const shellForLabel = (label: string): Option.Option<string> => {
  if (label === "linux" || label === "macOS") {
    return Option.some("bash");
  }
  if (label === "windows") {
    return Option.some("pwsh");
  }
  if (Str.includes("ubuntu-")(label) || Str.includes("macos")(label)) {
    return Option.some("bash");
  }
  if (Str.includes("windows-")(label)) {
    return Option.some("pwsh");
  }
  return Option.none();
};

/**
 * Finds the shell a job's run steps get from its runner labels, unless the labels come from an
 * expression.
 */
export const runnerDefaultShell = (job: NormalJob): Option.Option<string> => {
  const { runsOn } = job.model;
  if (runsOn.type === "expr") {
    return Option.none();
  }
  return Arr.findFirst(runsOn.value.labels, shellForLabel);
};

/**
 * Lists every step of a job, spreading each parallel group into its members with their position in
 * the group.
 */
const rawSteps = (job: NormalJob): readonly Step[] =>
  pipe(
    job.model.steps,
    Arr.flatMap((raw, index): readonly Step[] => {
      if (raw.type === "step") {
        return [{ index, parallelIndex: Option.none(), model: raw.step, job }];
      }
      if (raw.type === "parallel") {
        return pipe(
          raw.steps,
          Arr.map((model, parallel) => ({
            index,
            parallelIndex: Option.some(parallel),
            model,
            job,
          })),
        );
      }
      return [];
    }),
  );

/** Lists the steps of a job that can run, leaving out those whose condition always skips them. */
export const stepsOf = (job: NormalJob): readonly Step[] =>
  Arr.filter(rawSteps(job), (step) => keepsRunning(step.model.if));

/** Points at a step inside its job, through its parallel group when it is in one. */
export const stepLocation = (step: Step): SymbolicLocation => {
  const base = withKeys("steps", step.index)(jobLocation(step.job));
  const located = Option.match(step.parallelIndex, {
    onNone: () => base,
    onSome: (parallel) => withKeys("parallel", parallel)(base),
  });
  return annotated("this step")(located);
};

/** Narrows a step location to its name, or its id, so a finding underlines something short. */
const gripOf = (
  location: SymbolicLocation,
  name: Option.Option<string>,
  id: Option.Option<string>,
): SymbolicLocation => {
  if (Option.isSome(name)) {
    return withKeys("name")(location);
  }
  if (Option.isSome(id)) {
    return withKeys("id")(location);
  }
  return location;
};

/**
 * Turns a configured shell into its value and location when it is a literal, and into nothing known
 * when it is an expression.
 */
const defaultShellOf = (
  defaults: Option.Option<LoE<string>>,
  location: SymbolicLocation,
): Option.Option<Option.Option<readonly [string, SymbolicLocation]>> =>
  pipe(
    defaults,
    Option.map((shell) => {
      if (shell.type === "literal") {
        return Option.some([shell.value, location] as const);
      }
      return Option.none();
    }),
  );

/**
 * Key path of the default shell in a job's or workflow's defaults section.
 * @hime5 fu4.workflow-steps.default-shell-path
 */
const DEFAULT_SHELL = ["defaults", "run", "shell"] as const;

/** Reads the run shell out of a defaults section. */
const shellIn = (defaults: Option.Option<Defaults>): Option.Option<LoE<string>> =>
  pipe(
    defaults,
    Option.flatMap((each) => each.run),
    Option.flatMap((run) => run.shell),
  );

/** A value paired with the place in the workflow where it was found. */
type Located = readonly [string, SymbolicLocation];

/**
 * Finds the shell set for a run step by the step itself, its job's defaults or the workflow's
 * defaults, nearest first.
 */
const declaredShell = (
  step: Step,
  shell: Option.Option<LoE<string>>,
): Option.Option<Option.Option<readonly [string, SymbolicLocation]>> => {
  const own = pipe(stepLocation(step), withKeys("shell"), annotated("shell defined here"));
  const jobAt = pipe(
    jobLocation(step.job),
    withKeys(...DEFAULT_SHELL),
    annotated("job default shell defined here"),
  );
  const workflowAt = pipe(
    workflowLocation(step.job.workflow),
    withKeys(...DEFAULT_SHELL),
    annotated("workflow default shell defined here"),
  );
  return pipe(
    defaultShellOf(shell, own),
    Option.orElse(() => defaultShellOf(shellIn(step.job.model.defaults), jobAt)),
    Option.orElse(() => defaultShellOf(shellIn(step.job.workflow.model.defaults), workflowAt)),
  );
};

/** Shell a job's runner chooses for run steps, located at its runs-on key. */
const impliedShell = (job: NormalJob): Option.Option<Located> => {
  const location = annotated("shell implied by runner")(withKeys("runs-on")(jobLocation(job)));
  return Option.map(runnerDefaultShell(job), (shell): Located => [shell, location]);
};

/** Shell a run step executes with, declared or implied by the runner, with where it comes from. */
const runShell = (step: Step): Option.Option<Located> => {
  const { body } = step.model;
  if (body.type !== "run") {
    return Option.none();
  }
  return Option.match(declaredShell(step, body.shell), {
    onSome: (explicit) => explicit,
    onNone: () => impliedShell(step.job),
  });
};

/** Reduces a step body to the uses or run fields every audit reads. */
const bodyOf = (model: StepModel): StepBodyCommon => {
  if (model.body.type === "uses") {
    return model.body;
  }
  return { type: "run", run: model.body.run };
};

/** Presents a workflow step in the shape the audits share with composite action steps. */
export const stepView = (step: Step): StepView => {
  const location = stepLocation(step);
  return {
    kind: "workflow",
    input: step.job.workflow,
    document: step.job.workflow.document,
    order: [step.index, Option.getOrElse(step.parallelIndex, () => NOT_PARALLEL)],
    name: step.model.name,
    id: step.model.id,
    if: step.model.if,
    env: step.model.env,
    body: bodyOf(step.model),
    location,
    locationWithGrip: gripOf(location, step.model.name, step.model.id),
    matrix: matrixOf(step.job),
    envIsStatic: (context) =>
      envIsStatic(context)([step.model.env, step.job.model.env, step.job.workflow.model.env]),
    shell: () => runShell(step),
    getInput: workflowInput(step.job.workflow),
    job: Option.some(step.job),
    action: Option.none(),
    index: step.index,
  };
};

/**
 * Collects a job's own condition and the conditions of its runnable steps, each mapped by its own
 * callback.
 */
export const conditionsOf = <Found>(
  job: NormalJob,
  ofJob: (condition: If) => Found,
  ofStep: (condition: If, step: Step) => Found,
): readonly Found[] => [
  ...job.model.if.pipe(Option.toArray, Arr.map(ofJob)),
  ...Arr.flatMap(stepsOf(job), (step) =>
    step.model.if.pipe(
      Option.toArray,
      Arr.map((condition) => ofStep(condition, step)),
    ),
  ),
];

/** Lists the if conditions of a job and its steps with where each is written. */
export const jobConditions = (job: NormalJob): readonly (readonly [If, SymbolicLocation])[] =>
  conditionsOf(
    job,
    (condition) => [condition, jobLocation(job)] as const,
    (condition, step) => [condition, stepLocation(step)] as const,
  );
