import type { Option } from "effect";

import type { YamlNode } from "#/config/index.ts";

import type {
  CacheMode,
  DockerUses,
  EnvValue,
  If,
  LoE,
  Permissions,
  Uses,
} from "./common-model.ts";

/** Kinds of input a person can give when dispatching a workflow by hand. */
export type DispatchInputType = "boolean" | "choice" | "environment" | "number" | "string";

/** Kinds of input a calling workflow can pass through workflow_call. */
export type CallInputType = Exclude<DispatchInputType, "choice" | "environment">;

/** Interface a workflow exposes to callers: its inputs, outputs and secrets. */
export interface WorkflowCallEvent {
  readonly inputs: ReadonlyMap<string, CallInputType>;
  readonly outputs: ReadonlyMap<string, string>;
  readonly secrets: readonly string[];
}

/** Inputs a workflow asks for when it is dispatched by hand. */
export interface WorkflowDispatchEvent {
  readonly inputs: ReadonlyMap<string, DispatchInputType>;
}

/** Settings under one trigger event, or the default when the event is listed bare. */
export type EventBody =
  | { readonly type: "default" }
  | { readonly type: "body"; readonly node: YamlNode; readonly types: readonly string[] };

/** Form the on key is written in, as a single event, a list or a mapping. */
export type TriggerSyntax =
  | { readonly type: "scalar" }
  | { readonly type: "sequence"; readonly events: readonly string[] }
  | { readonly type: "mapping" };

/**
 * Events that start a workflow, how they are written, and the reusable and manual entry points they
 * declare.
 */
export interface Trigger {
  readonly events: ReadonlyMap<string, EventBody>;
  readonly syntax: TriggerSyntax;
  readonly workflowCall: Option.Option<WorkflowCallEvent>;
  readonly workflowDispatch: Option.Option<WorkflowDispatchEvent>;
}

/** Shell and working directory that run steps use unless they set their own. */
export interface RunDefaults {
  readonly shell: Option.Option<LoE<string>>;
  readonly workingDirectory: Option.Option<string>;
}

/** Default settings a workflow or job applies to its steps. */
export interface Defaults {
  readonly run: Option.Option<RunDefaults>;
}

/** Group runs are serialized in, and whether a new run cancels one in progress. */
export type Concurrency =
  | { readonly type: "bare"; readonly group: string }
  | { readonly type: "rich"; readonly group: string; readonly cancelInProgress: LoE<boolean> };

/** Runners a job asks for, by labels or by a runner group. */
export type RunsOn =
  | { readonly type: "target"; readonly labels: readonly string[] }
  | {
      readonly type: "group";
      readonly group: Option.Option<string>;
      readonly labels: readonly string[];
    };

/** Deployment environment a job targets, with an optional URL. */
export type DeploymentEnvironment =
  | { readonly type: "name"; readonly name: string }
  | { readonly type: "name-url"; readonly name: string; readonly url: Option.Option<string> };

/** Fields every step has whether it runs a command or uses an action. */
export interface SharedStepFields {
  readonly id: Option.Option<string>;
  readonly if: Option.Option<If>;
  readonly name: Option.Option<string>;
  readonly env: LoE<ReadonlyMap<string, EnvValue>>;
}

/** What a step does: use an action with inputs, or run a script in a shell. */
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

/** One step of a job as read from the workflow. */
export interface StepModel extends SharedStepFields {
  readonly body: StepBody;
}

/**
 * Entry of a job's steps: a single step, parallel steps, or a control entry with no step of its
 * own.
 */
export type RawStep =
  | { readonly type: "step"; readonly step: StepModel }
  | { readonly type: "parallel"; readonly steps: readonly StepModel[] }
  | { readonly type: "control" };

/** Value in a strategy matrix, as YAML null, scalar, list or mapping. */
export type MatrixValue =
  | { readonly kind: "null" }
  | { readonly kind: "scalar"; readonly text: string }
  | { readonly kind: "array"; readonly items: readonly MatrixValue[] }
  | { readonly kind: "object"; readonly entries: readonly (readonly [string, MatrixValue])[] };

/** Key and value pairs of one include or exclude entry of a matrix. */
export type MatrixRow = readonly (readonly [string, MatrixValue])[];

/** Strategy matrix of a job: its dimensions and the rows it includes and excludes. */
export interface Matrix {
  readonly include: LoE<readonly MatrixRow[]>;
  readonly exclude: LoE<readonly MatrixRow[]>;
  readonly dimensions: LoE<readonly (readonly [string, LoE<readonly MatrixValue[]>])[]>;
}

/** How a job is expanded into several runs. */
export interface Strategy {
  readonly matrix: Option.Option<LoE<Matrix>>;
}

/** Login a job uses to pull a container image from a private registry. */
export interface DockerCredentials {
  readonly username: Option.Option<string>;
  readonly password: Option.Option<string>;
}

/** Container a job or service runs in, as a bare image or with credentials and environment. */
export type Container =
  | { readonly type: "name"; readonly image: LoE<DockerUses> }
  | {
      readonly type: "container";
      readonly image: LoE<DockerUses>;
      readonly credentials: Option.Option<DockerCredentials>;
      readonly env: LoE<ReadonlyMap<string, EnvValue>>;
    };

/** Job that runs steps on a runner, as read from the workflow. */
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

/** Secrets passed to a reusable workflow, either all inherited or listed one by one. */
export type Secrets =
  | { readonly type: "inherit" }
  | { readonly type: "env"; readonly env: ReadonlyMap<string, EnvValue> };

/** Job that calls another workflow instead of running steps itself. */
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

/** Any job in a workflow, whether it runs steps or calls a reusable workflow. */
export type JobModel = NormalJobModel | ReusableJobModel;

/** GitHub Actions workflow file as read into data for the audits. */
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
