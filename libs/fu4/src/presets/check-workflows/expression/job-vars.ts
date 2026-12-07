import { Option, pipe } from "effect";

import type { Project } from "#/config/index.ts";
import { strict } from "#/presets/expression/index.ts";
import type { Job } from "#/presets/workflow/index.ts";

import type { ExprEnv, Vars } from "./env.ts";
import { matrixType } from "./matrix-type.ts";
import { needsType } from "./outputs.ts";
import type { JobInfo } from "./outputs.ts";

/** Expression environment and project a job's checks run in. */
export interface Scope {
  readonly env: ExprEnv;
  readonly project: Project;
}

/** Contexts that differ per job: matrix, needs and steps. */
export type JobVars = Pick<Vars, "matrix" | "needs" | "steps">;

/**
 * Builds the matrix, needs and steps contexts for a job from its strategy and the jobs it depends
 * on.
 */
export const jobVars =
  (scope: Scope) =>
  (job: Job, infos: Readonly<Record<string, JobInfo>>): JobVars => {
    const needs = Option.some(needsType(scope.env)(scope.project)(job, infos));
    const env: ExprEnv = { ...scope.env, vars: () => ({ ...scope.env.vars(), needs }) };
    const matrix = pipe(
      Option.fromNullishOr(job.strategy),
      Option.flatMap((strategy) => Option.fromNullishOr(strategy.matrix)),
      Option.map(matrixType(env)),
    );
    return { needs, matrix, steps: Option.some(strict()) };
  };
