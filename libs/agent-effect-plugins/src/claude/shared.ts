import { Schema } from "effect";

import type { Decodes, SdkBackgroundTaskSummary, SdkSessionCronSummary } from "./decodes.ts";

/**
 * Payload fields every hook event carries, such as the session, transcript and working directory.
 * @hime5 agent-effect-plugins.shared.base-fields
 */
export const baseFields = {
  session_id: Schema.String,
  transcript_path: Schema.String,
  cwd: Schema.String,
  prompt_id: Schema.optionalKey(Schema.String),
  permission_mode: Schema.optionalKey(Schema.String),
  agent_id: Schema.optionalKey(Schema.String),
  agent_type: Schema.optionalKey(Schema.String),
  effort: Schema.Struct({ level: Schema.String }).pipe(Schema.optionalKey),
};

/** Decoders of the payload fields shared by every hook event. */
export type BaseFields = typeof baseFields;

/** Which MCP server a tool or resource came from and how it was configured. */
export const McpServerProvenance = Schema.Struct({ name: Schema.String, source: Schema.String });

/** What a permission rule does with a tool call: allow it, deny it or ask the user. */
export const PermissionBehavior = Schema.Literals(["allow", "deny", "ask"]);

/** Settings file or scope a permission change is written to. */
const PermissionUpdateDestination = Schema.Literals([
  "userSettings",
  "projectSettings",
  "localSettings",
  "session",
  "cliArg",
]);

/** Session-wide mode that decides how tool calls are approved. */
const PermissionMode = Schema.Literals([
  "default",
  "acceptEdits",
  "bypassPermissions",
  "plan",
  "dontAsk",
  "auto",
]);

/** One permission rule: the tool it covers and, optionally, the content it matches. */
const PermissionRuleValue = Schema.Struct({
  toolName: Schema.String,
  ruleContent: Schema.optionalKey(Schema.String),
});

/**
 * Fields of a permission change that adds, replaces or removes rules.
 * @hime5 agent-effect-plugins.shared.rules-fields
 */
const rulesFields = {
  rules: Schema.Array(PermissionRuleValue),
  behavior: PermissionBehavior,
  destination: PermissionUpdateDestination,
};

/**
 * Fields of a permission change that adds or removes working directories.
 * @hime5 agent-effect-plugins.shared.directories-fields
 */
const directoriesFields = {
  directories: Schema.Array(Schema.String),
  destination: PermissionUpdateDestination,
};

/** One change to permissions that a hook payload reports or an answer requests. */
export const PermissionUpdate = Schema.Union([
  Schema.Struct({ type: Schema.Literal("addRules"), ...rulesFields }),
  Schema.Struct({ type: Schema.Literal("replaceRules"), ...rulesFields }),
  Schema.Struct({ type: Schema.Literal("removeRules"), ...rulesFields }),
  Schema.Struct({
    type: Schema.Literal("setMode"),
    mode: PermissionMode,
    destination: PermissionUpdateDestination,
  }),
  Schema.Struct({ type: Schema.Literal("addDirectories"), ...directoriesFields }),
  Schema.Struct({ type: Schema.Literal("removeDirectories"), ...directoriesFields }),
]);

/**
 * Summary of a task running in the background of a session, such as a shell command or subagent.
 */
export const BackgroundTaskSummary = Schema.Struct({
  id: Schema.String,
  type: Schema.String,
  status: Schema.String,
  description: Schema.String,
  command: Schema.optionalKey(Schema.String),
  agent_type: Schema.optionalKey(Schema.String),
  server: Schema.optionalKey(Schema.String),
  tool: Schema.optionalKey(Schema.String),
  name: Schema.optionalKey(Schema.String),
}) satisfies Decodes<SdkBackgroundTaskSummary>;

/** Summary of a scheduled prompt registered in a session. */
export const SessionCronSummary = Schema.Struct({
  id: Schema.String,
  schedule: Schema.String,
  recurring: Schema.Boolean,
  prompt: Schema.String,
}) satisfies Decodes<SdkSessionCronSummary>;

/** How the user answered an MCP server's request for input. */
export const ElicitationAction = Schema.Literals(["accept", "decline", "cancel"]);

/** Whether an MCP server asks for input through a form or a URL. */
export const ElicitationMode = Schema.Literals(["form", "url"]);

/** Free-form JSON object in a hook payload. */
export const JsonObject = Schema.Record(Schema.String, Schema.Unknown);

/** Whether context compaction was started by the user or automatically. */
export const CompactTrigger = Schema.Literals(["manual", "auto"]);

/** Text field a hook payload may leave out. */
export const OptionalString = Schema.optionalKey(Schema.String);

/** Number a hook payload may leave out, such as a duration. */
export const OptionalFinite = Schema.optionalKey(Schema.Finite);
