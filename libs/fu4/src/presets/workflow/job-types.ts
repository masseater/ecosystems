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

/** A step that runs a shell script, with its shell and working directory. */
export interface ExecRun {
  readonly type: "run";
  readonly run?: Text;
  readonly shell?: Text;
  readonly workingDirectory?: Text;
  readonly runPosition?: Position;
}

/** A with entry passed to an action, keeping the key's source text. */
export interface Input {
  readonly name: Text;
  readonly value: Text;
}

/**
 * A step that runs an action named by uses, with its with inputs and Docker entrypoint and args.
 */
export interface ExecAction {
  readonly type: "action";
  readonly uses?: Text;
  readonly inputs?: Readonly<Record<string, Input>>;
  readonly entrypoint?: Text;
  readonly args?: Text;
}

/** What a step executes: either a script or an action. */
export type Exec = ExecAction | ExecRun;

/**
 * A YAML value inside a matrix kept as objects, arrays and strings with their positions, since
 * matrix values can be any shape.
 */
export type RawValue =
  | (Position & { readonly type: "object"; readonly props: Readonly<Record<string, RawValue>> })
  | (Position & { readonly type: "array"; readonly elems: readonly RawValue[] })
  | (Position & { readonly type: "string"; readonly value: string });

/** One matrix key and the list of values it expands to, or an expression producing them. */
export interface MatrixRow {
  readonly name?: Text;
  readonly values: readonly RawValue[];
  readonly expression?: Text;
}

/** One key and value inside an include or exclude combination. */
export interface MatrixAssign {
  readonly key: Text;
  readonly value: RawValue;
}

/** One include or exclude entry: the keys it sets, or an expression. */
export interface MatrixCombination {
  readonly assigns: Readonly<Record<string, MatrixAssign>>;
  readonly expression?: Text;
}

/** The include or exclude list of a matrix, or an expression producing it. */
export interface MatrixCombinations {
  readonly combinations: readonly MatrixCombination[];
  readonly expression?: Text;
}

/** Values a job is expanded over, with the include and exclude adjustments. */
export interface Matrix extends Position {
  readonly rows: Readonly<Record<string, MatrixRow>>;
  readonly include?: MatrixCombinations;
  readonly exclude?: MatrixCombinations;
  readonly expression?: Text;
}

/** How a job is run across a matrix: the matrix itself, fail-fast and the parallel limit. */
export interface Strategy {
  readonly matrix?: Matrix;
  readonly failFast?: Bool;
  readonly maxParallel?: Int;
}

/** One environment variable definition, keeping its key's source text. */
export interface EnvVar {
  readonly name: Text;
  readonly value: Text;
}

/**
 * Environment variables set at workflow, job, step or container level, or an expression producing
 * them.
 */
export interface Env {
  readonly vars: Readonly<Record<string, EnvVar>>;
  readonly expression?: Text;
}

/** One entry of a job's steps with its condition, environment, error tolerance and timeout. */
export interface Step {
  readonly id?: Text;
  readonly condition?: Text;
  readonly name?: Text;
  readonly exec?: Exec;
  readonly env?: Env;
  readonly continueOnError?: Bool;
  readonly timeoutMinutes?: Float;
}

/** Registry login for a job or service container image. */
export interface Credentials {
  readonly username?: Text;
  readonly password?: Text;
  readonly expression?: Text;
}

/** Docker container a job or service runs in, with its image, ports, volumes and options. */
export interface Container {
  readonly image?: Text;
  readonly credentials?: Credentials;
  readonly env?: Env;
  readonly ports: readonly Text[];
  readonly volumes: readonly Text[];
  readonly options?: Text;
}

/** A sidecar container a job starts, named by its key. */
export interface Service {
  readonly name: Text;
  readonly container: Container;
}

/** The service containers of a job, or an expression producing them. */
export interface Services {
  readonly value: Readonly<Record<string, Service>>;
  readonly expression?: Text;
}

/** Labels or group that pick the machine a job runs on. */
export interface Runner {
  readonly labels: readonly Text[];
  readonly labelsExpression?: Text;
  readonly group?: Text;
}

/** A with or secrets entry a job passes to a reusable workflow it calls. */
export interface CallValue {
  readonly name: Text;
  readonly value: Text;
}

/** A job that calls a reusable workflow, with the inputs and secrets it passes. */
export interface WorkflowCall {
  readonly uses?: Text;
  readonly inputs: Readonly<Record<string, CallValue>>;
  readonly secrets: Readonly<Record<string, CallValue>>;
  readonly inheritSecrets: boolean;
}

/** Custom runner image a job publishes when it finishes, with its version and condition. */
export interface Snapshot {
  readonly imageName?: Text;
  readonly version?: Text;
  readonly condition?: Text;
}

/** One job of a workflow with every setting the checks read, positioned for reporting. */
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

/** A whole GitHub Actions workflow file as the checks read it: triggers, defaults and jobs. */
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
