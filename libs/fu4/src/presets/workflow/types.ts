import type { Position } from "#/config/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

/** @hime5 fu4.types.bool */
export interface Bool extends Position {
  readonly value: boolean;
  readonly expression?: Text;
}

/** @hime5 fu4.types.int */
export interface Int {
  readonly value: number;
  readonly expression?: Text;
}

/** @hime5 fu4.types.float */
export interface Float {
  readonly value: number;
  readonly expression?: Text;
}

/** @hime5 fu4.types.event-filter */
export interface EventFilter {
  readonly name: Text;
  readonly values: readonly Text[];
}

/** @hime5 fu4.types.webhook-event */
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

/** @hime5 fu4.types.schedule-entry */
export interface ScheduleEntry {
  readonly cron: Text;
  readonly timezone?: Text;
}

/** @hime5 fu4.types.schedule-event */
export interface ScheduleEvent {
  readonly type: "schedule";
  readonly schedules: readonly ScheduleEntry[];
}

/** @hime5 fu4.types.dispatch-input-type-by-name */
export const DISPATCH_INPUT_TYPE = {
  none: "none",
  string: "string",
  number: "number",
  boolean: "boolean",
  choice: "choice",
  environment: "environment",
} as const;

export type DispatchInputType = (typeof DISPATCH_INPUT_TYPE)[keyof typeof DISPATCH_INPUT_TYPE];

export type CallValueType = Exclude<DispatchInputType, "none" | "choice" | "environment">;

/** @hime5 fu4.types.dispatch-input */
export interface DispatchInput {
  readonly name: Text;
  readonly description?: Text;
  readonly required?: Bool;
  readonly default?: Text;
  readonly kind: DispatchInputType;
  readonly options: readonly Text[];
}

/** @hime5 fu4.types.workflow-dispatch-event */
export interface WorkflowDispatchEvent extends Position {
  readonly type: "workflow_dispatch";
  readonly inputs: Readonly<Record<string, DispatchInput>>;
}

/** @hime5 fu4.types.repository-dispatch-event */
export interface RepositoryDispatchEvent {
  readonly type: "repository_dispatch";
  readonly types: readonly Text[];
}

/** @hime5 fu4.types.call-input-type-by-name */
export const CALL_INPUT_TYPE = {
  invalid: "invalid",
  boolean: DISPATCH_INPUT_TYPE.boolean,
  number: DISPATCH_INPUT_TYPE.number,
  string: DISPATCH_INPUT_TYPE.string,
} as const;

export type CallInputType = (typeof CALL_INPUT_TYPE)[keyof typeof CALL_INPUT_TYPE];

/** @hime5 fu4.types.call-event-input */
export interface CallEventInput {
  readonly id: string;
  readonly name: Text;
  readonly description?: Text;
  readonly default?: Text;
  readonly required?: Bool;
  readonly kind: CallInputType;
}

/** @hime5 fu4.types.call-event-secret */
export interface CallEventSecret {
  readonly name: Text;
  readonly description?: Text;
  readonly required?: Bool;
}

/** @hime5 fu4.types.call-event-output */
export interface CallEventOutput {
  readonly name: Text;
  readonly description?: Text;
  readonly value?: Text;
}

/** @hime5 fu4.types.workflow-call-event */
export interface WorkflowCallEvent extends Position {
  readonly type: "workflow_call";
  readonly inputs: readonly CallEventInput[];
  readonly secrets?: Readonly<Record<string, CallEventSecret>>;
  readonly outputs: Readonly<Record<string, CallEventOutput>>;
}

/** @hime5 fu4.types.image-version-event */
export interface ImageVersionEvent {
  readonly type: "image_version";
  readonly names: readonly Text[];
  readonly versions: readonly Text[];
}

/** @hime5 fu4.types.event */
export type Event =
  | WebhookEvent
  | ScheduleEvent
  | WorkflowDispatchEvent
  | RepositoryDispatchEvent
  | WorkflowCallEvent
  | ImageVersionEvent;

/** @hime5 fu4.types.permission-scope */
export interface PermissionScope {
  readonly name: Text;
  readonly value: Text;
}

/** @hime5 fu4.types.permissions */
export interface Permissions {
  readonly all?: Text;
  readonly scopes: Readonly<Record<string, PermissionScope>>;
}

/** @hime5 fu4.types.defaults-run */
export interface DefaultsRun {
  readonly shell?: Text;
  readonly workingDirectory?: Text;
}

/** @hime5 fu4.types.defaults */
export interface Defaults {
  readonly run?: DefaultsRun;
}

/** @hime5 fu4.types.concurrency */
export interface Concurrency {
  readonly group?: Text;
  readonly cancelInProgress?: Bool;
}

/** @hime5 fu4.types.environment */
export interface Environment {
  readonly name?: Text;
  readonly url?: Text;
  readonly deployment?: Bool;
}
