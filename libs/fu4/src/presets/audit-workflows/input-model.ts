import type { Option } from "effect";

import type { Source } from "#/config/index.ts";
import type { Document } from "#/presets/yamlpath/index.ts";

import type { ActionModel } from "./action-model.ts";
import type { DependabotModel } from "./dependabot-model.ts";
import type { PreCommitConfigModel, PreCommitHooksModel } from "./pre-commit-model.ts";
import type {
  NormalJobModel,
  ReusableJobModel,
  StepModel,
  WorkflowModel,
} from "./workflow-model.ts";

/**
 * Fields every audited file carries: where it lives, its parsed source and the YAML document that
 * findings point into.
 */
export interface InputBase {
  readonly filename: string;
  readonly path: string;
  readonly source: Source;
  readonly document: Document;
}

/** An audited GitHub Actions workflow file together with its decoded workflow model. */
export interface WorkflowInput extends InputBase {
  readonly kind: "workflow";
  readonly model: WorkflowModel;
}

/**
 * An audited composite or JavaScript action definition (action.yml) together with its decoded
 * model.
 */
export interface ActionInput extends InputBase {
  readonly kind: "action";
  readonly model: ActionModel;
}

/** An audited Dependabot configuration file together with its decoded update settings. */
export interface DependabotInput extends InputBase {
  readonly kind: "dependabot";
  readonly model: DependabotModel;
}

/** An audited pre-commit configuration file together with the hook repositories it pins. */
export interface PreCommitConfigInput extends InputBase {
  readonly kind: "pre-commit-config";
  readonly model: PreCommitConfigModel;
}

/** An audited pre-commit hooks manifest together with the hook ids it publishes. */
export interface PreCommitHooksInput extends InputBase {
  readonly kind: "pre-commit-hooks";
  readonly model: PreCommitHooksModel;
}

/** Any file the audit reads, tagged by kind so each rule can pick the files it understands. */
export type AuditInput =
  | WorkflowInput
  | ActionInput
  | DependabotInput
  | PreCommitConfigInput
  | PreCommitHooksInput;

/** A workflow job that runs its own steps, linked back to the workflow that defines it. */
export interface NormalJob {
  readonly id: string;
  readonly model: NormalJobModel;
  readonly workflow: WorkflowInput;
}

/**
 * A workflow job that calls a reusable workflow instead of running steps, linked back to its
 * workflow.
 */
export interface ReusableJob {
  readonly id: string;
  readonly model: ReusableJobModel;
  readonly workflow: WorkflowInput;
}

/**
 * Either kind of workflow job, so rules that look at every job can tell steps from reusable calls.
 */
export type Job =
  | { readonly type: "normal"; readonly job: NormalJob }
  | { readonly type: "reusable"; readonly job: ReusableJob };

/**
 * One step of a job with its position, its position inside a parallel group if any, and the job it
 * belongs to.
 */
export interface Step {
  readonly index: number;
  readonly parallelIndex: Option.Option<number>;
  readonly model: StepModel;
  readonly job: NormalJob;
}
