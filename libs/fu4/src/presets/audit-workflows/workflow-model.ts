import type { Option } from "effect";

import type { YamlNode } from "#/config/index.ts";
import { DISPATCH_INPUT_TYPE } from "#/presets/workflow/index.ts";

import type {
  CacheMode,
  DockerUses,
  EnvValue,
  If,
  LoE,
  Permissions,
  Uses,
} from "./common-model.ts";

export { DISPATCH_INPUT_TYPE } from "#/presets/workflow/index.ts";

export const DISPATCH_INPUT_TYPES = [
  DISPATCH_INPUT_TYPE.boolean,
  DISPATCH_INPUT_TYPE.choice,
  DISPATCH_INPUT_TYPE.environment,
  DISPATCH_INPUT_TYPE.number,
  DISPATCH_INPUT_TYPE.string,
] as const;

export type DispatchInputType = (typeof DISPATCH_INPUT_TYPES)[number];

export type CallInputType = Exclude<DispatchInputType, "choice" | "environment">;

/** @hime5 fu4.workflow-model.workflow-call-event */
export interface WorkflowCallEvent {
  readonly inputs: ReadonlyMap<string, CallInputType>;
  readonly outputs: ReadonlyMap<string, string>;
  readonly secrets: readonly string[];
}

/** @hime5 fu4.workflow-model.workflow-dispatch-event */
export interface WorkflowDispatchEvent {
  readonly inputs: ReadonlyMap<string, DispatchInputType>;
}

/** @hime5 fu4.workflow-model.event-body */
export type EventBody =
  | { readonly type: "default" }
  | { readonly type: "body"; readonly node: YamlNode; readonly types: readonly string[] };

/** @hime5 fu4.workflow-model.trigger-syntax */
export type TriggerSyntax =
  | { readonly type: "scalar" }
  | { readonly type: "sequence"; readonly events: readonly string[] }
  | { readonly type: "mapping" };

/** @hime5 fu4.workflow-model.trigger */
export interface Trigger {
  readonly events: ReadonlyMap<string, EventBody>;
  readonly syntax: TriggerSyntax;
  readonly workflowCall: Option.Option<WorkflowCallEvent>;
  readonly workflowDispatch: Option.Option<WorkflowDispatchEvent>;
}

/** @hime5 fu4.workflow-model.run-defaults */
export interface RunDefaults {
  readonly shell: Option.Option<LoE<string>>;
  readonly workingDirectory: Option.Option<string>;
}

/** @hime5 fu4.workflow-model.defaults */
export interface Defaults {
  readonly run: Option.Option<RunDefaults>;
}

/** @hime5 fu4.workflow-model.concurrency */
export type Concurrency =
  | { readonly type: "bare"; readonly group: string }
  | { readonly type: "rich"; readonly group: string; readonly cancelInProgress: LoE<boolean> };

/** @hime5 fu4.workflow-model.runs-on */
export type RunsOn =
  | { readonly type: "target"; readonly labels: readonly string[] }
  | {
      readonly type: "group";
      readonly group: Option.Option<string>;
      readonly labels: readonly string[];
    };

/** @hime5 fu4.workflow-model.deployment-environment */
export type DeploymentEnvironment =
  | { readonly type: "name"; readonly name: string }
  | { readonly type: "name-url"; readonly name: string; readonly url: Option.Option<string> };

/** @hime5 fu4.workflow-model.shared-step-fields */
export interface SharedStepFields {
  readonly id: Option.Option<string>;
  readonly if: Option.Option<If>;
  readonly name: Option.Option<string>;
  readonly env: LoE<ReadonlyMap<string, EnvValue>>;
}

/** @hime5 fu4.workflow-model.step-body */
export type StepBody =
  | {
      readonly type: "uses";
      readonly uses: Uses;
      readonly with: LoE<ReadonlyMap<string, EnvValue>>;
    }
  | {
      readonly type: "run";
      readonly run: string;
      readonly workingDirectory: Option.Option<string>;
      readonly shell: Option.Option<LoE<string>>;
    };

/** @hime5 fu4.workflow-model.step-model */
export interface StepModel extends SharedStepFields {
  readonly body: StepBody;
}

/** @hime5 fu4.workflow-model.raw-step */
export type RawStep =
  | { readonly type: "step"; readonly step: StepModel }
  | { readonly type: "parallel"; readonly steps: readonly StepModel[] }
  | { readonly type: "control" };

/** @hime5 fu4.workflow-model.matrix-value */
export type MatrixValue =
  | { readonly kind: "null" }
  | { readonly kind: "scalar"; readonly text: string }
  | { readonly kind: "array"; readonly items: readonly MatrixValue[] }
  | { readonly kind: "object"; readonly entries: readonly (readonly [string, MatrixValue])[] };

/** @hime5 fu4.workflow-model.matrix-row */
export type MatrixRow = readonly (readonly [string, MatrixValue])[];

/** @hime5 fu4.workflow-model.matrix */
export interface Matrix {
  readonly include: LoE<readonly MatrixRow[]>;
  readonly exclude: LoE<readonly MatrixRow[]>;
  readonly dimensions: LoE<readonly (readonly [string, LoE<readonly MatrixValue[]>])[]>;
}

/** @hime5 fu4.workflow-model.strategy */
export interface Strategy {
  readonly matrix: Option.Option<LoE<Matrix>>;
}

/** @hime5 fu4.workflow-model.docker-credentials */
export interface DockerCredentials {
  readonly username: Option.Option<string>;
  readonly password: Option.Option<string>;
}

/** @hime5 fu4.workflow-model.container */
export type Container =
  | { readonly type: "name"; readonly image: LoE<DockerUses> }
  | {
      readonly type: "container";
      readonly image: LoE<DockerUses>;
      readonly credentials: Option.Option<DockerCredentials>;
      readonly env: LoE<ReadonlyMap<string, EnvValue>>;
    };

/** @hime5 fu4.workflow-model.normal-job-model */
export interface NormalJobModel {
  readonly type: "normal";
  readonly name: Option.Option<string>;
  readonly cacheMode: Option.Option<CacheMode>;
  readonly permissions: Permissions;
  readonly needs: readonly string[];
  readonly if: Option.Option<If>;
  readonly runsOn: LoE<RunsOn>;
  readonly environment: Option.Option<DeploymentEnvironment>;
  readonly concurrency: Option.Option<Concurrency>;
  readonly env: LoE<ReadonlyMap<string, EnvValue>>;
  readonly defaults: Option.Option<Defaults>;
  readonly steps: readonly RawStep[];
  readonly strategy: Option.Option<Strategy>;
  readonly container: Option.Option<Container>;
  readonly services: LoE<readonly (readonly [string, Container])[]>;
}

/** @hime5 fu4.workflow-model.secrets */
export type Secrets =
  | { readonly type: "inherit" }
  | { readonly type: "env"; readonly env: ReadonlyMap<string, EnvValue> };

/** @hime5 fu4.workflow-model.reusable-job-model */
export interface ReusableJobModel {
  readonly type: "reusable";
  readonly name: Option.Option<string>;
  readonly cacheMode: Option.Option<CacheMode>;
  readonly permissions: Permissions;
  readonly needs: readonly string[];
  readonly if: Option.Option<If>;
  readonly uses: Uses;
  readonly with: LoE<ReadonlyMap<string, EnvValue>>;
  readonly secrets: Option.Option<Secrets>;
}

/** @hime5 fu4.workflow-model.job-model */
export type JobModel = NormalJobModel | ReusableJobModel;

/** @hime5 fu4.workflow-model.workflow-model */
export interface WorkflowModel {
  readonly name: Option.Option<string>;
  readonly runName: Option.Option<string>;
  readonly on: Trigger;
  readonly cacheMode: Option.Option<CacheMode>;
  readonly permissions: Permissions;
  readonly env: LoE<ReadonlyMap<string, EnvValue>>;
  readonly defaults: Option.Option<Defaults>;
  readonly concurrency: Option.Option<Concurrency>;
  readonly jobs: readonly (readonly [string, JobModel])[];
}

export type { EnvValue } from "./common-model.ts";
