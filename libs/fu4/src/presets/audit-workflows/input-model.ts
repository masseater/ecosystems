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

/** @hime5 fu4.input-model.input-base */
export interface InputBase {
  readonly filename: string;
  readonly path: string;
  readonly source: Source;
  readonly document: Document;
}

/** @hime5 fu4.input-model.workflow-input */
export interface WorkflowInput extends InputBase {
  readonly kind: "workflow";
  readonly model: WorkflowModel;
}

/** @hime5 fu4.input-model.action-input */
export interface ActionInput extends InputBase {
  readonly kind: "action";
  readonly model: ActionModel;
}

/** @hime5 fu4.input-model.dependabot-input */
export interface DependabotInput extends InputBase {
  readonly kind: "dependabot";
  readonly model: DependabotModel;
}

/** @hime5 fu4.input-model.pre-commit-config-input */
export interface PreCommitConfigInput extends InputBase {
  readonly kind: "pre-commit-config";
  readonly model: PreCommitConfigModel;
}

/** @hime5 fu4.input-model.pre-commit-hooks-input */
export interface PreCommitHooksInput extends InputBase {
  readonly kind: "pre-commit-hooks";
  readonly model: PreCommitHooksModel;
}

/** @hime5 fu4.input-model.audit-input */
export type AuditInput =
  | WorkflowInput
  | ActionInput
  | DependabotInput
  | PreCommitConfigInput
  | PreCommitHooksInput;

/** @hime5 fu4.input-model.normal-job */
export interface NormalJob {
  readonly id: string;
  readonly model: NormalJobModel;
  readonly workflow: WorkflowInput;
}

/** @hime5 fu4.input-model.reusable-job */
export interface ReusableJob {
  readonly id: string;
  readonly model: ReusableJobModel;
  readonly workflow: WorkflowInput;
}

/** @hime5 fu4.input-model.job */
export type Job =
  | { readonly type: "normal"; readonly job: NormalJob }
  | { readonly type: "reusable"; readonly job: ReusableJob };

/** @hime5 fu4.input-model.step */
export interface Step {
  readonly index: number;
  readonly parallelIndex: Option.Option<number>;
  readonly model: StepModel;
  readonly job: NormalJob;
}
