import { Schema } from "effect";

import type {
  Decodes,
  ConfigChangeHookInput,
  CwdChangedHookInput,
  DirectoryAddedHookInput,
  ElicitationHookInput,
  ElicitationResultHookInput,
  FileChangedHookInput,
  InstructionsLoadedHookInput,
  InterruptHookInput,
  MessageDisplayHookInput,
  NotificationHookInput,
  PermissionDeniedHookInput,
  PermissionRequestHookInput,
  PostCompactHookInput,
  PostModelSwitchHookInput,
  PostToolBatchHookInput,
  PostToolUseFailureHookInput,
  PostToolUseHookInput,
  PreCompactHookInput,
  PreModelSwitchHookInput,
  PreSkillShellCommandHookInput,
  PreToolUseHookInput,
  SessionEndHookInput,
  SessionStartHookInput,
  SetupHookInput,
  StopFailureHookInput,
  StopHookInput,
  TaskCompletedHookInput,
  TaskCreatedHookInput,
  TeammateIdleHookInput,
  UserPromptExpansionHookInput,
  UserPromptSubmitHookInput,
  WorktreeCreateHookInput,
  WorktreeRemoveHookInput,
  SubagentStartHookInput,
  SubagentStopHookInput,
} from "./decodes.ts";
import {
  event,
  OptionalMcpServer,
  PromptSource,
  BatchedToolCall,
  SkillCommand,
  toolCall,
  modelSwitch,
  stopping,
  task,
  subagentStart,
  subagentStop,
} from "./event-parts.ts";
import {
  CompactTrigger,
  ElicitationAction,
  ElicitationMode,
  JsonObject,
  OptionalFinite,
  OptionalString,
  PermissionUpdate,
} from "./shared.ts";

export type { EventFields } from "./event-parts.ts";

/**
 * Decoders for the JSON payload Claude Code sends on stdin for each hook event, checked against the
 * SDK's own input types.
 * @hime5 agent-effect-plugins.events.hook-inputs
 */
export const HookInputs = {
  PreToolUse: event("PreToolUse", toolCall) satisfies Decodes<PreToolUseHookInput>,
  PostToolUse: event("PostToolUse", {
    ...toolCall,
    tool_response: Schema.Unknown,
    duration_ms: OptionalFinite,
  }) satisfies Decodes<PostToolUseHookInput>,
  PostToolUseFailure: event("PostToolUseFailure", {
    ...toolCall,
    error: Schema.String,
    is_interrupt: Schema.optionalKey(Schema.Boolean),
    duration_ms: OptionalFinite,
  }) satisfies Decodes<PostToolUseFailureHookInput>,
  PostToolBatch: event("PostToolBatch", {
    tool_calls: Schema.Array(BatchedToolCall),
  }) satisfies Decodes<PostToolBatchHookInput>,
  Notification: event("Notification", {
    message: Schema.String,
    title: OptionalString,
    notification_type: Schema.String,
  }) satisfies Decodes<NotificationHookInput>,
  UserPromptSubmit: event("UserPromptSubmit", {
    prompt: Schema.String,
    source: PromptSource,
    session_title: OptionalString,
  }) satisfies Decodes<UserPromptSubmitHookInput>,
  UserPromptExpansion: event("UserPromptExpansion", {
    expansion_type: Schema.Literals(["slash_command", "mcp_prompt"]),
    command_name: Schema.String,
    command_args: Schema.String,
    command_source: OptionalString,
    prompt: Schema.String,
  }) satisfies Decodes<UserPromptExpansionHookInput>,
  SessionStart: event("SessionStart", {
    source: Schema.Literals(["startup", "resume", "clear", "compact", "fork"]),
    model: OptionalString,
    session_title: OptionalString,
    seconds_since_last_response: OptionalFinite,
    context_tokens: OptionalFinite,
    prompt_cache_likely_expired: Schema.optionalKey(Schema.Boolean),
    estimated_cache_write_usd: OptionalFinite,
  }) satisfies Decodes<SessionStartHookInput>,
  SessionEnd: event("SessionEnd", {
    reason: Schema.Literals(["clear", "resume", "logout", "prompt_input_exit", "other"]),
  }) satisfies Decodes<SessionEndHookInput>,
  Stop: event("Stop", stopping) satisfies Decodes<StopHookInput>,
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
  }) satisfies Decodes<StopFailureHookInput>,
  Interrupt: event("Interrupt", {
    source: Schema.Literals(["user", "session", "system"]),
    reason: Schema.Literals(["stop", "permission_denied", "rewind", "other"]),
    via: Schema.Literals(["terminal", "client"]).pipe(Schema.optionalKey),
  }) satisfies Decodes<InterruptHookInput>,
  SubagentStart: subagentStart.annotate({
    identifier: "SubagentStartInput",
  }) satisfies Decodes<SubagentStartHookInput>,
  SubagentStop: subagentStop.annotate({
    identifier: "SubagentStopInput",
  }) satisfies Decodes<SubagentStopHookInput>,
  PreCompact: event("PreCompact", {
    trigger: CompactTrigger,
    custom_instructions: Schema.String.pipe(Schema.NullOr),
  }) satisfies Decodes<PreCompactHookInput>,
  PostCompact: event("PostCompact", {
    trigger: CompactTrigger,
    compact_summary: Schema.String,
  }) satisfies Decodes<PostCompactHookInput>,
  PreModelSwitch: event("PreModelSwitch", {
    ...modelSwitch,
    source: Schema.Literals(["command", "picker", "sdk"]),
  }) satisfies Decodes<PreModelSwitchHookInput>,
  PostModelSwitch: event("PostModelSwitch", {
    ...modelSwitch,
    source: Schema.Literals(["command", "picker", "sdk", "auto", "resume"]),
  }) satisfies Decodes<PostModelSwitchHookInput>,
  PermissionRequest: event("PermissionRequest", {
    tool_name: Schema.String,
    tool_input: Schema.Unknown,
    permission_suggestions: PermissionUpdate.pipe(Schema.Array, Schema.optionalKey),
    mcp_server: OptionalMcpServer,
  }) satisfies Decodes<PermissionRequestHookInput>,
  PermissionDenied: event("PermissionDenied", {
    ...toolCall,
    reason: Schema.String,
  }) satisfies Decodes<PermissionDeniedHookInput>,
  Setup: event("Setup", {
    trigger: Schema.Literals(["init", "maintenance"]),
  }) satisfies Decodes<SetupHookInput>,
  TeammateIdle: event("TeammateIdle", {
    teammate_name: Schema.String,
    team_name: Schema.String,
  }) satisfies Decodes<TeammateIdleHookInput>,
  TaskCreated: event("TaskCreated", task) satisfies Decodes<TaskCreatedHookInput>,
  TaskCompleted: event("TaskCompleted", task) satisfies Decodes<TaskCompletedHookInput>,
  Elicitation: event("Elicitation", {
    mcp_server_name: Schema.String,
    message: Schema.String,
    mode: ElicitationMode.pipe(Schema.optionalKey),
    url: OptionalString,
    elicitation_id: OptionalString,
    requested_schema: JsonObject.pipe(Schema.optionalKey),
  }) satisfies Decodes<ElicitationHookInput>,
  ElicitationResult: event("ElicitationResult", {
    mcp_server_name: Schema.String,
    elicitation_id: OptionalString,
    mode: ElicitationMode.pipe(Schema.optionalKey),
    action: ElicitationAction,
    content: JsonObject.pipe(Schema.optionalKey),
  }) satisfies Decodes<ElicitationResultHookInput>,
  ConfigChange: event("ConfigChange", {
    source: Schema.Literals([
      "user_settings",
      "project_settings",
      "local_settings",
      "policy_settings",
      "skills",
    ]),
    file_path: OptionalString,
  }) satisfies Decodes<ConfigChangeHookInput>,
  WorktreeCreate: event("WorktreeCreate", {
    name: Schema.String,
  }) satisfies Decodes<WorktreeCreateHookInput>,
  WorktreeRemove: event("WorktreeRemove", {
    worktree_path: Schema.String,
  }) satisfies Decodes<WorktreeRemoveHookInput>,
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
  }) satisfies Decodes<InstructionsLoadedHookInput>,
  CwdChanged: event("CwdChanged", {
    old_cwd: Schema.String,
    new_cwd: Schema.String,
  }) satisfies Decodes<CwdChangedHookInput>,
  FileChanged: event("FileChanged", {
    file_path: Schema.String,
    event: Schema.Literals(["change", "add", "unlink"]),
  }) satisfies Decodes<FileChangedHookInput>,
  DirectoryAdded: event("DirectoryAdded", {
    directory: Schema.String,
    source: Schema.Literals(["slash_command", "register_repo_root"]),
  }) satisfies Decodes<DirectoryAddedHookInput>,
  MessageDisplay: event("MessageDisplay", {
    turn_id: Schema.String,
    message_id: Schema.String,
    index: Schema.Finite,
    final: Schema.Boolean,
    delta: Schema.String,
  }) satisfies Decodes<MessageDisplayHookInput>,
  PreSkillShellCommand: event("PreSkillShellCommand", {
    tool_name: Schema.String,
    tool_input: SkillCommand,
    tool_use_id: Schema.String,
    command_name: Schema.String,
    command_source: OptionalString,
    invoked_by: Schema.Literals(["user", "claude", "other"]),
  }) satisfies Decodes<PreSkillShellCommandHookInput>,
};

/** Names of every hook event Claude Code can fire. */
export type HookEvent = keyof typeof HookInputs;

/** Decoded payload a hook receives for one event. */
export type HookInput<Event extends HookEvent> = (typeof HookInputs)[Event]["Type"];

/** Hook events that concern a single tool call and so carry a tool name and input. */
export type ToolEvent = Extract<
  HookEvent,
  "PreToolUse" | "PostToolUse" | "PostToolUseFailure" | "PermissionRequest" | "PermissionDenied"
>;
