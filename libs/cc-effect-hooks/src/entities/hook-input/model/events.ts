import { Schema } from "effect";

import {
  BackgroundTaskSummary,
  CompactTrigger,
  ElicitationAction,
  ElicitationMode,
  JsonObject,
  McpServerProvenance,
  OptionalFinite,
  OptionalString,
  PermissionUpdate,
  SessionCronSummary,
  baseFields,
} from "./shared.ts";
import type { BaseFields } from "./shared.ts";

/** The fields of one event's input: the base fields, its name and its own fields. */
export type EventFields<Name extends string, Fields extends Schema.Struct.Fields> = BaseFields & {
  readonly hook_event_name: Schema.Literal<Name>;
} & Fields;

const event = <Name extends string, Fields extends Schema.Struct.Fields>(
  name: Name,
  fields: Fields,
): Schema.Struct<EventFields<Name, Fields>> =>
  Schema.Struct({ ...baseFields, hook_event_name: Schema.Literal(name), ...fields }).annotate({
    identifier: `${name}Input`,
  });

const OptionalMcpServer = Schema.optionalKey(McpServerProvenance);

const PromptSource = Schema.Literals([
  "user",
  "sdk",
  "system",
  "loop_wakeup",
  "schedule_wakeup",
  "poll_event",
]).pipe(Schema.optionalKey);

const BatchedToolCall = Schema.Struct({
  tool_name: Schema.String,
  tool_input: Schema.Unknown,
  tool_use_id: Schema.String,
  tool_response: Schema.optionalKey(Schema.Unknown),
});

const SkillCommand = Schema.Struct({ command: Schema.String });

const toolCall = {
  tool_name: Schema.String,
  tool_input: Schema.Unknown,
  tool_use_id: Schema.String,
  mcp_server: OptionalMcpServer,
};

const modelSwitch = {
  from_model: Schema.String,
  to_model: Schema.String,
  requested_model: Schema.String.pipe(Schema.NullOr),
  context_tokens: Schema.Finite,
  prompt_cache_warm: Schema.Boolean,
  cache_ttl: Schema.Literals(["5m", "1h"]),
  estimated_cache_write_usd: Schema.Finite,
  pricing: Schema.Literals(["configured", "catalog", "default"]),
};

const stopping = {
  stop_hook_active: Schema.Boolean,
  last_assistant_message: OptionalString,
  background_tasks: BackgroundTaskSummary.pipe(Schema.Array, Schema.optionalKey),
  session_crons: SessionCronSummary.pipe(Schema.Array, Schema.optionalKey),
};

const subagent = { agent_id: Schema.String, agent_type: Schema.String };

const task = {
  task_id: Schema.String,
  task_subject: Schema.String,
  task_description: OptionalString,
  teammate_name: OptionalString,
  team_name: OptionalString,
};

/** What Claude Code sends to a hook for each event, keyed by the event's name. */
export const HookInputs = {
  PreToolUse: event("PreToolUse", toolCall),
  PostToolUse: event("PostToolUse", {
    ...toolCall,
    tool_response: Schema.Unknown,
    duration_ms: OptionalFinite,
  }),
  PostToolUseFailure: event("PostToolUseFailure", {
    ...toolCall,
    error: Schema.String,
    is_interrupt: Schema.optionalKey(Schema.Boolean),
    duration_ms: OptionalFinite,
  }),
  PostToolBatch: event("PostToolBatch", { tool_calls: Schema.Array(BatchedToolCall) }),
  Notification: event("Notification", {
    message: Schema.String,
    title: OptionalString,
    notification_type: Schema.String,
  }),
  UserPromptSubmit: event("UserPromptSubmit", {
    prompt: Schema.String,
    source: PromptSource,
    session_title: OptionalString,
  }),
  UserPromptExpansion: event("UserPromptExpansion", {
    expansion_type: Schema.Literals(["slash_command", "mcp_prompt"]),
    command_name: Schema.String,
    command_args: Schema.String,
    command_source: OptionalString,
    prompt: Schema.String,
  }),
  SessionStart: event("SessionStart", {
    source: Schema.Literals(["startup", "resume", "clear", "compact", "fork"]),
    model: OptionalString,
    session_title: OptionalString,
    seconds_since_last_response: OptionalFinite,
    context_tokens: OptionalFinite,
    prompt_cache_likely_expired: Schema.optionalKey(Schema.Boolean),
    estimated_cache_write_usd: OptionalFinite,
  }),
  SessionEnd: event("SessionEnd", {
    reason: Schema.Literals(["clear", "resume", "logout", "prompt_input_exit", "other"]),
  }),
  Stop: event("Stop", stopping),
  StopFailure: event("StopFailure", {
    error: Schema.Literals([
      "authentication_failed",
      "oauth_org_not_allowed",
      "account_on_hold",
      "verification_required",
      "billing_error",
      "rate_limit",
      "overloaded",
      "invalid_request",
      "model_not_found",
      "server_error",
      "unknown",
      "max_output_tokens",
      "cloud_credential_error",
    ]),
    error_details: OptionalString,
    last_assistant_message: OptionalString,
  }),
  SubagentStart: Schema.Struct({
    ...baseFields,
    hook_event_name: Schema.Literal("SubagentStart"),
    ...subagent,
  }).annotate({ identifier: "SubagentStartInput" }),
  SubagentStop: Schema.Struct({
    ...baseFields,
    hook_event_name: Schema.Literal("SubagentStop"),
    ...stopping,
    ...subagent,
    agent_transcript_path: Schema.String,
  }).annotate({ identifier: "SubagentStopInput" }),
  PreCompact: event("PreCompact", {
    trigger: CompactTrigger,
    custom_instructions: Schema.String.pipe(Schema.NullOr),
  }),
  PostCompact: event("PostCompact", { trigger: CompactTrigger, compact_summary: Schema.String }),
  PreModelSwitch: event("PreModelSwitch", {
    ...modelSwitch,
    source: Schema.Literals(["command", "picker", "sdk"]),
  }),
  PostModelSwitch: event("PostModelSwitch", {
    ...modelSwitch,
    source: Schema.Literals(["command", "picker", "sdk", "auto", "resume"]),
  }),
  PermissionRequest: event("PermissionRequest", {
    tool_name: Schema.String,
    tool_input: Schema.Unknown,
    permission_suggestions: PermissionUpdate.pipe(Schema.Array, Schema.optionalKey),
    mcp_server: OptionalMcpServer,
  }),
  PermissionDenied: event("PermissionDenied", { ...toolCall, reason: Schema.String }),
  Setup: event("Setup", { trigger: Schema.Literals(["init", "maintenance"]) }),
  TeammateIdle: event("TeammateIdle", {
    teammate_name: Schema.String,
    team_name: Schema.String,
  }),
  TaskCreated: event("TaskCreated", task),
  TaskCompleted: event("TaskCompleted", task),
  Elicitation: event("Elicitation", {
    mcp_server_name: Schema.String,
    message: Schema.String,
    mode: ElicitationMode.pipe(Schema.optionalKey),
    url: OptionalString,
    elicitation_id: OptionalString,
    requested_schema: JsonObject.pipe(Schema.optionalKey),
  }),
  ElicitationResult: event("ElicitationResult", {
    mcp_server_name: Schema.String,
    elicitation_id: OptionalString,
    mode: ElicitationMode.pipe(Schema.optionalKey),
    action: ElicitationAction,
    content: JsonObject.pipe(Schema.optionalKey),
  }),
  ConfigChange: event("ConfigChange", {
    source: Schema.Literals([
      "user_settings",
      "project_settings",
      "local_settings",
      "policy_settings",
      "skills",
    ]),
    file_path: OptionalString,
  }),
  WorktreeCreate: event("WorktreeCreate", { name: Schema.String }),
  WorktreeRemove: event("WorktreeRemove", { worktree_path: Schema.String }),
  InstructionsLoaded: event("InstructionsLoaded", {
    file_path: Schema.String,
    memory_type: Schema.Literals(["User", "Project", "Local", "Managed"]),
    load_reason: Schema.Literals([
      "session_start",
      "nested_traversal",
      "path_glob_match",
      "include",
      "compact",
    ]),
    globs: Schema.String.pipe(Schema.Array, Schema.optionalKey),
    trigger_file_path: OptionalString,
    parent_file_path: OptionalString,
  }),
  CwdChanged: event("CwdChanged", { old_cwd: Schema.String, new_cwd: Schema.String }),
  FileChanged: event("FileChanged", {
    file_path: Schema.String,
    event: Schema.Literals(["change", "add", "unlink"]),
  }),
  DirectoryAdded: event("DirectoryAdded", {
    directory: Schema.String,
    source: Schema.Literals(["slash_command", "register_repo_root"]),
  }),
  MessageDisplay: event("MessageDisplay", {
    turn_id: Schema.String,
    message_id: Schema.String,
    index: Schema.Finite,
    final: Schema.Boolean,
    delta: Schema.String,
  }),
  PreSkillShellCommand: event("PreSkillShellCommand", {
    tool_name: Schema.String,
    tool_input: SkillCommand,
    tool_use_id: Schema.String,
    command_name: Schema.String,
    command_source: OptionalString,
    invoked_by: Schema.Literals(["user", "claude", "other"]),
  }),
};

/** The name of a hook event. */
export type HookEvent = keyof typeof HookInputs;

/** What Claude Code sends to a hook for the event. */
export type HookInput<Event extends HookEvent> = (typeof HookInputs)[Event]["Type"];

/** The events whose input names a tool, so that a matcher picks tools. */
export type ToolEvent =
  | "PreToolUse"
  | "PostToolUse"
  | "PostToolUseFailure"
  | "PermissionRequest"
  | "PermissionDenied";
