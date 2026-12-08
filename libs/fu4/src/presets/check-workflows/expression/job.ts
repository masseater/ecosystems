import { Option, Record as Rec, pipe } from "effect";

import { describe } from "#/presets/expression/index.ts";
import { quote } from "#/presets/text/index.ts";
import type { Job, Runner } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import { checkCall } from "./call.ts";
import type { ExprEnv } from "./env.ts";
import type { Scope } from "./job-vars.ts";
import { checkConcurrency, checkContainer, checkDefaults, checkEnv, checkIf } from "./sections.ts";
import {
  checkBool,
  checkNumber,
  checkObjectExpr,
  checkOne,
  checkString,
  checkStrings,
} from "./strings.ts";
import type { Maybe } from "./strings.ts";

/**
 * Path of the runs-on section, named in findings about its expressions.
 * @hime5 fu4.job.runs-on-section
 */
const RUNS_ON = "jobs.<job_id>.runs-on";

/**
 * Expression types accepted as runner labels in runs-on.
 * @hime5 fu4.job.label-kinds
 */
const LABEL_KINDS = new Set(["array", "string", "any"]);

/**
 * Checks runner labels in runs-on, requiring an expression there to evaluate to a string or an
 * array.
 */
const checkLabels = (env: ExprEnv, runner: Runner): void => {
  const expression = Option.fromNullishOr(runner.labelsExpression);
  if (Option.isNone(expression)) {
    checkStrings(env)(runner.labels, RUNS_ON);
    return;
  }
  const type = Option.filter(
    checkOne(env)(expression.value, 'runner label at "runs-on" section', RUNS_ON),
    (found) => !LABEL_KINDS.has(found.kind),
  );
  for (const found of Option.toArray(type)) {
    env.fail(
      expression.value,
      `type of expression at "runs-on" must be string or array but found type ${quote(describe(found))}`,
    );
  }
};

/** Checks the expressions of a job's runner labels and runner group. */
const checkRunsOn = (env: ExprEnv, job: Job): void => {
  for (const runner of Option.toArray(Option.fromNullishOr(job.runsOn))) {
    checkLabels(env, runner);
    checkString(env)(runner.group, RUNS_ON);
  }
};

/**
 * Checks that fail-fast and max-parallel expressions in a job strategy have boolean and number
 * types.
 */
const checkStrategy = (env: ExprEnv, job: Job): void => {
  for (const strategy of Option.toArray(Option.fromNullishOr(job.strategy))) {
    checkBool(env)(strategy.failFast, "jobs.<job_id>.strategy");
    checkNumber(env)(strategy.maxParallel, "integer value", "jobs.<job_id>.strategy");
  }
};

/** Checks the expressions of a job's service containers. */
const checkServices = (env: ExprEnv, job: Job): void => {
  for (const services of Option.toArray(Option.fromNullishOr(job.services))) {
    checkObjectExpr(env)(services.expression, "services", "jobs.<job_id>.services");
    for (const service of Rec.values(services.value)) {
      checkContainer(env)(service.container, "jobs.<job_id>.services", "<service_id>");
    }
  }
};

/**
 * Checks expressions controlling how a job runs: continue-on-error, timeout, container, services
 * and strategy.
 */
const checkRuntime = (env: ExprEnv, job: Job): void => {
  checkBool(env)(job.continueOnError, "jobs.<job_id>.continue-on-error");
  checkNumber(env)(job.timeoutMinutes, "float number value", "jobs.<job_id>.timeout-minutes");
  checkContainer(env)(job.container, "jobs.<job_id>.container", "");
  checkServices(env, job);
  checkStrategy(env, job);
};

/** Condition of a job's snapshot section, if it has one. */
const snapshotIf = (job: Job): Maybe<Text> =>
  pipe(
    Option.fromNullishOr(job.snapshot),
    Option.flatMap((snapshot) => Option.fromNullishOr(snapshot.condition)),
    Option.getOrUndefined,
  );

/** Checks expressions in a job's concurrency, env, defaults and if sections. */
const checkSections = (env: ExprEnv, job: Job): void => {
  checkConcurrency(env)(job.concurrency, "jobs.<job_id>.concurrency");
  checkEnv(env)(job.env, "jobs.<job_id>.env");
  checkDefaults(env)(job.defaults, "jobs.<job_id>.defaults.run");
  checkIf(env)(job.condition, "jobs.<job_id>.if");
};

/**
 * Checks a job's expressions that are evaluated before its steps run, when step outputs are not yet
 * available.
 */
export const checkJobPre =
  (scope: Scope) =>
  (job: Job): void => {
    const { env } = scope;
    checkString(env)(job.name, "jobs.<job_id>.name");
    checkStrings(env)(job.needs, "");
    checkRunsOn(env, job);
    checkSections(env, job);
    checkRuntime(env, job);
    checkCall(env)(scope.project)(job.workflowCall);
    checkIf(env)(snapshotIf(job), "jobs.<job_id>.snapshot.if");
  };

/**
 * Checks a job's expressions evaluated after its steps, such as environment and outputs, which may
 * read step results.
 */
export const checkJobPost =
  (env: ExprEnv) =>
  (job: Job): void => {
    for (const environment of Option.toArray(Option.fromNullishOr(job.environment))) {
      checkString(env)(environment.name, "jobs.<job_id>.environment");
      checkString(env)(environment.url, "jobs.<job_id>.environment.url");
      checkBool(env)(environment.deployment, "jobs.<job_id>.environment");
    }
    for (const output of Rec.values(job.outputs)) {
      checkString(env)(output, "jobs.<job_id>.outputs.<output_id>");
    }
  };
