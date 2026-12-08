import { Array as Arr, Option, Record as Rec, pipe } from "effect";

import { STRING, loose, strict } from "#/presets/expression/index.ts";
import type { ObjectType } from "#/presets/expression/index.ts";
import type { Workflow, WorkflowCallEvent } from "#/presets/workflow/index.ts";

import type { ExprEnv } from "./env.ts";
import { checkEvents, withEventVars } from "./events.ts";
import type { EventVars } from "./events.ts";
import { jobInfos } from "./outputs.ts";
import type { JobInfo } from "./outputs.ts";
import { checkConcurrency, checkDefaults, checkEnv } from "./sections.ts";
import { checkString } from "./strings.ts";

/** Checks workflow-level expressions and returns the context types its trigger events provide. */
export const checkWorkflow =
  (env: ExprEnv) =>
  (workflow: Workflow): EventVars => {
    checkString(env)(workflow.name, "");
    const vars = checkEvents(env)(workflow.on ?? []);
    const after = withEventVars(env)(vars);
    checkString(after)(workflow.runName, "run-name");
    checkEnv(after)(workflow.env, "env");
    checkDefaults(after)(workflow.defaults, "");
    checkConcurrency(after)(workflow.concurrency, "concurrency");
    return vars;
  };

/** Workflow_call trigger of a workflow, when it can be called by another. */
const callEventOf = (workflow: Workflow): Option.Option<WorkflowCallEvent> =>
  pipe(
    workflow.on ?? [],
    Arr.findFirst((event): event is WorkflowCallEvent => event.type === "workflow_call"),
  );

/** Outputs a dependent job sees from a job, open-ended when that job calls a reusable workflow. */
const outputsType = (info: JobInfo): ObjectType => {
  if (info.type === "call") {
    return loose();
  }
  return strict(Rec.fromIterableWith(info.outputs, (name) => [name, STRING]));
};

/** Jobs context of a reusable workflow, giving each job's outputs. */
const jobsType = (infos: Readonly<Record<string, JobInfo>>): ObjectType =>
  strict(
    pipe(
      infos,
      Rec.map((info) => strict({ outputs: outputsType(info) })),
    ),
  );

/**
 * Jobs context for a reusable workflow's output values, present only when it declares outputs and
 * has jobs.
 */
export const callOutputsJobs = (workflow: Workflow): Option.Option<ObjectType> =>
  pipe(
    callEventOf(workflow),
    Option.filter((call) => !Rec.isEmptyRecord(call.outputs)),
    Option.map(() => jobInfos(workflow)),
    Option.filter((infos) => !Rec.isEmptyRecord(infos)),
    Option.map(jobsType),
  );

/** Checks the value expressions of a reusable workflow's outputs. */
export const checkCallOutputs =
  (env: ExprEnv) =>
  (workflow: Workflow): void => {
    for (const call of Option.toArray(callEventOf(workflow))) {
      for (const output of Rec.values(call.outputs)) {
        checkString(env)(output.value, "on.workflow_call.outputs.<output_id>.value");
      }
    }
  };
