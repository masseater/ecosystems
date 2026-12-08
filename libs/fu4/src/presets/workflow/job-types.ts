import type { Position } from "#/config/index.ts";
import type {
  Bool,
  Concurrency,
  Defaults,
  Environment,
  Event,
  Float,
  Int,
  Permissions,
} from "#/presets/workflow/types.ts";
import type { Text } from "#/presets/yaml/index.ts";

/** @hime5 fu4.job-types.exec-run */
export interface ExecRun {
  readonly type: "run";
  readonly run?: Text;
  readonly shell?: Text;
  readonly workingDirectory?: Text;
  readonly runPosition?: Position;
}

/** @hime5 fu4.job-types.input */
export interface Input {
  readonly name: Text;
  readonly value: Text;
}

/** @hime5 fu4.job-types.exec-action */
export interface ExecAction {
  readonly type: "action";
  readonly uses?: Text;
  readonly inputs?: Readonly<Record<string, Input>>;
  readonly entrypoint?: Text;
  readonly args?: Text;
}

/** @hime5 fu4.job-types.exec */
export type Exec = ExecAction | ExecRun;

/** @hime5 fu4.job-types.raw-value */
export type RawValue =
  | (Position & { readonly type: "object"; readonly props: Readonly<Record<string, RawValue>> })
  | (Position & { readonly type: "array"; readonly elems: readonly RawValue[] })
  | (Position & { readonly type: "string"; readonly value: string });

/** @hime5 fu4.job-types.matrix-row */
export interface MatrixRow {
  readonly name?: Text;
  readonly values: readonly RawValue[];
  readonly expression?: Text;
}

/** @hime5 fu4.job-types.matrix-assign */
export interface MatrixAssign {
  readonly key: Text;
  readonly value: RawValue;
}

/** @hime5 fu4.job-types.matrix-combination */
export interface MatrixCombination {
  readonly assigns: Readonly<Record<string, MatrixAssign>>;
  readonly expression?: Text;
}

/** @hime5 fu4.job-types.matrix-combinations */
export interface MatrixCombinations {
  readonly combinations: readonly MatrixCombination[];
  readonly expression?: Text;
}

/** @hime5 fu4.job-types.matrix */
export interface Matrix extends Position {
  readonly rows: Readonly<Record<string, MatrixRow>>;
  readonly include?: MatrixCombinations;
  readonly exclude?: MatrixCombinations;
  readonly expression?: Text;
}

/** @hime5 fu4.job-types.strategy */
export interface Strategy {
  readonly matrix?: Matrix;
  readonly failFast?: Bool;
  readonly maxParallel?: Int;
}

/** @hime5 fu4.job-types.env-var */
export interface EnvVar {
  readonly name: Text;
  readonly value: Text;
}

/** @hime5 fu4.job-types.env */
export interface Env {
  readonly vars: Readonly<Record<string, EnvVar>>;
  readonly expression?: Text;
}

/** @hime5 fu4.job-types.step */
export interface Step {
  readonly id?: Text;
  readonly condition?: Text;
  readonly name?: Text;
  readonly exec?: Exec;
  readonly env?: Env;
  readonly continueOnError?: Bool;
  readonly timeoutMinutes?: Float;
}

/** @hime5 fu4.job-types.credentials */
export interface Credentials {
  readonly username?: Text;
  readonly password?: Text;
  readonly expression?: Text;
}

/** @hime5 fu4.job-types.container */
export interface Container {
  readonly image?: Text;
  readonly credentials?: Credentials;
  readonly env?: Env;
  readonly ports: readonly Text[];
  readonly volumes: readonly Text[];
  readonly options?: Text;
}

/** @hime5 fu4.job-types.service */
export interface Service {
  readonly name: Text;
  readonly container: Container;
}

/** @hime5 fu4.job-types.services */
export interface Services {
  readonly value: Readonly<Record<string, Service>>;
  readonly expression?: Text;
}

/** @hime5 fu4.job-types.runner */
export interface Runner {
  readonly labels: readonly Text[];
  readonly labelsExpression?: Text;
  readonly group?: Text;
}

/** @hime5 fu4.job-types.call-value */
export interface CallValue {
  readonly name: Text;
  readonly value: Text;
}

/** @hime5 fu4.job-types.workflow-call */
export interface WorkflowCall {
  readonly uses?: Text;
  readonly inputs: Readonly<Record<string, CallValue>>;
  readonly secrets: Readonly<Record<string, CallValue>>;
  readonly inheritSecrets: boolean;
}

/** @hime5 fu4.job-types.snapshot */
export interface Snapshot {
  readonly imageName?: Text;
  readonly version?: Text;
  readonly condition?: Text;
}

/** @hime5 fu4.job-types.job */
export interface Job extends Position {
  readonly id: Text;
  readonly name?: Text;
  readonly needs: readonly Text[];
  readonly runsOn?: Runner;
  readonly permissions?: Permissions;
  readonly environment?: Environment;
  readonly concurrency?: Concurrency;
  readonly outputs: Readonly<Record<string, Text>>;
  readonly env?: Env;
  readonly defaults?: Defaults;
  readonly condition?: Text;
  readonly steps?: readonly Step[];
  readonly timeoutMinutes?: Float;
  readonly strategy?: Strategy;
  readonly continueOnError?: Bool;
  readonly container?: Container;
  readonly services?: Services;
  readonly workflowCall?: WorkflowCall;
  readonly snapshot?: Snapshot;
}

/** @hime5 fu4.job-types.workflow */
export interface Workflow {
  readonly name?: Text;
  readonly runName?: Text;
  readonly on?: readonly Event[];
  readonly permissions?: Permissions;
  readonly env?: Env;
  readonly defaults?: Defaults;
  readonly concurrency?: Concurrency;
  readonly jobs?: Readonly<Record<string, Job>>;
}
