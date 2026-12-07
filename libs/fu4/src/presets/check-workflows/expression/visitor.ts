import { Option } from "effect";

import type { RuleContext } from "#/config/index.ts";
import { settingsOf } from "#/presets/check-workflows/settings.ts";
import type { Fail, Visitor } from "#/presets/check-workflows/workflow-rule.ts";

import type { ExprEnv, Vars } from "./env.ts";
import { jobVars } from "./job-vars.ts";
import { checkJobPost, checkJobPre } from "./job.ts";
import { jobInfos } from "./outputs.ts";
import type { JobInfo } from "./outputs.ts";
import { checkStep } from "./step.ts";
import { callOutputsJobs, checkCallOutputs, checkWorkflow } from "./workflow.ts";

/**
 * Expression contexts with nothing known yet, before the workflow is read.
 * @hime5 fu4.visitor.empty-vars
 */
const EMPTY_VARS: Vars = {
  matrix: Option.none(),
  steps: Option.none(),
  needs: Option.none(),
  secrets: Option.none(),
  inputs: Option.none(),
  dispatchInputs: Option.none(),
  jobs: Option.none(),
};

/**
 * Contexts that belong to one job and are cleared when the job ends.
 * @hime5 fu4.visitor.job-reset
 */
const JOB_RESET = { matrix: Option.none(), steps: Option.none(), needs: Option.none() } as const;

/** Reporter and rule context the expression check runs with. */
export interface Target {
  readonly fail: Fail;
  readonly context: RuleContext;
}

/**
 * Checks the expressions of a workflow while walking it, tracking which contexts each workflow, job
 * and step makes available.
 */
export const expressionVisitor = ({ fail, context }: Target): Visitor => {
  let vars = EMPTY_VARS;
  let infos: Readonly<Record<string, JobInfo>> = {};
  const env: ExprEnv = { fail, configVars: settingsOf(context).configVariables, vars: () => vars };
  const scope = { env, project: context.project };
  return {
    workflowPre: (workflow): void => {
      vars = { ...EMPTY_VARS, ...checkWorkflow(env)(workflow) };
      infos = jobInfos(workflow);
    },
    jobPre: (job): void => {
      vars = { ...vars, ...jobVars(scope)(job, infos) };
      checkJobPre(scope)(job);
    },
    step: (step): void => {
      vars = { ...vars, steps: checkStep(scope)(step, vars.steps) };
    },
    jobPost: (job): void => {
      checkJobPost(env)(job);
      vars = { ...vars, ...JOB_RESET };
    },
    workflowPost: (workflow): void => {
      vars = { ...vars, jobs: callOutputsJobs(workflow) };
      checkCallOutputs(env)(workflow);
    },
  };
};
