import type { Position } from "#/config/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

/** A boolean setting that may also be given as an expression, positioned for reporting. */
export interface Bool extends Position {
  readonly value: boolean;
  readonly expression?: Text;
}

/** A whole-number setting that may also be given as an expression. */
export interface Int {
  readonly value: number;
  readonly expression?: Text;
}

/** A numeric setting that may also be given as an expression, such as a timeout in minutes. */
export interface Float {
  readonly value: number;
  readonly expression?: Text;
}

/** A branches, tags or paths filter of a trigger, keeping the key and its patterns. */
export interface EventFilter {
  readonly name: Text;
  readonly values: readonly Text[];
}

/**
 * A trigger on a repository webhook such as push or pull_request, with its activity types and
 * filters.
 */
export interface WebhookEvent extends Position {
  readonly type: "webhook";
  readonly hook: Text;
  readonly types: readonly Text[];
  readonly branches?: EventFilter;
  readonly branchesIgnore?: EventFilter;
  readonly tags?: EventFilter;
  readonly tagsIgnore?: EventFilter;
  readonly paths?: EventFilter;
  readonly pathsIgnore?: EventFilter;
  readonly workflows: readonly Text[];
}

/** One cron line of a scheduled trigger and its optional timezone. */
export interface ScheduleEntry {
  readonly cron: Text;
  readonly timezone?: Text;
}

/** A trigger that runs the workflow on cron schedules. */
export interface ScheduleEvent {
  readonly type: "schedule";
  readonly schedules: readonly ScheduleEntry[];
}

/** Kinds of value a manually dispatched workflow input can take. */
export type DispatchInputType = "none" | "string" | "number" | "boolean" | "choice" | "environment";

/** An input a person fills in when dispatching a workflow by hand. */
export interface DispatchInput {
  readonly name: Text;
  readonly description?: Text;
  readonly required?: Bool;
  readonly default?: Text;
  readonly kind: DispatchInputType;
  readonly options: readonly Text[];
}

/** A trigger that lets the workflow be started by hand with inputs. */
export interface WorkflowDispatchEvent extends Position {
  readonly type: "workflow_dispatch";
  readonly inputs: Readonly<Record<string, DispatchInput>>;
}

/** A trigger fired by an API call that sends custom event types. */
export interface RepositoryDispatchEvent {
  readonly type: "repository_dispatch";
  readonly types: readonly Text[];
}

/** Value kinds a workflow_call input may declare, with invalid for an unrecognized one. */
export type CallInputType = "invalid" | "boolean" | "number" | "string";

/**
 * An input a reusable workflow declares under workflow_call, with its default and whether it is
 * required.
 */
export interface CallEventInput {
  readonly id: string;
  readonly name: Text;
  readonly description?: Text;
  readonly default?: Text;
  readonly required?: Bool;
  readonly kind: CallInputType;
}

/** A secret a reusable workflow declares under workflow_call. */
export interface CallEventSecret {
  readonly name: Text;
  readonly description?: Text;
  readonly required?: Bool;
}

/** A value a reusable workflow returns to its caller under workflow_call. */
export interface CallEventOutput {
  readonly name: Text;
  readonly description?: Text;
  readonly value?: Text;
}

/**
 * A trigger that makes the workflow callable from other workflows, declaring its inputs, secrets
 * and outputs.
 */
export interface WorkflowCallEvent extends Position {
  readonly type: "workflow_call";
  readonly inputs: readonly CallEventInput[];
  readonly secrets?: Readonly<Record<string, CallEventSecret>>;
  readonly outputs: Readonly<Record<string, CallEventOutput>>;
}

/** A trigger fired when a custom runner image gets a new version. */
export interface ImageVersionEvent {
  readonly type: "image_version";
  readonly names: readonly Text[];
  readonly versions: readonly Text[];
}

/** Any trigger a workflow can list under on. */
export type Event =
  | WebhookEvent
  | ScheduleEvent
  | WorkflowDispatchEvent
  | RepositoryDispatchEvent
  | WorkflowCallEvent
  | ImageVersionEvent;

/** Access level granted to the token for one scope, such as contents or packages. */
export interface PermissionScope {
  readonly name: Text;
  readonly value: Text;
}

/** GITHUB_TOKEN access granted by a workflow or job, as one level for all scopes or per scope. */
export interface Permissions {
  readonly all?: Text;
  readonly scopes: Readonly<Record<string, PermissionScope>>;
}

/** Shell and working directory every run step inherits. */
export interface DefaultsRun {
  readonly shell?: Text;
  readonly workingDirectory?: Text;
}

/** Settings that steps inherit unless they set their own. */
export interface Defaults {
  readonly run?: DefaultsRun;
}

/**
 * Group that limits a workflow or job to one run at a time and whether a new run cancels the
 * running one.
 */
export interface Concurrency {
  readonly group?: Text;
  readonly cancelInProgress?: Bool;
}

/** Deployment environment a job targets, with its URL and whether a deployment is recorded. */
export interface Environment {
  readonly name?: Text;
  readonly url?: Text;
  readonly deployment?: Bool;
}
