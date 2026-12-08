import { Schema } from "effect";

import type { Decodes, SdkBackgroundTaskSummary, SdkSessionCronSummary } from "./decodes.ts";

/** @hime5 agent-effect-plugins.shared.base-fields Payload fields every hook event carries, such as the session, transcript and working directory. */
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

export type BaseFields = typeof baseFields;

export const McpServerProvenance = Schema.Struct({ name: Schema.String, source: Schema.String });

export const PermissionBehavior = Schema.Literals(["allow", "deny", "ask"]);

const PermissionUpdateDestination = Schema.Literals([
  "userSettings",
  "projectSettings",
  "localSettings",
  "session",
  "cliArg",
]);

const PermissionMode = Schema.Literals([
  "default",
  "acceptEdits",
  "bypassPermissions",
  "plan",
  "dontAsk",
  "auto",
]);

const PermissionRuleValue = Schema.Struct({
  toolName: Schema.String,
  ruleContent: Schema.optionalKey(Schema.String),
});

/** @hime5 agent-effect-plugins.shared.rules-fields Fields of a permission change that adds, replaces or removes rules. */
const rulesFields = {
  rules: Schema.Array(PermissionRuleValue),
  behavior: PermissionBehavior,
  destination: PermissionUpdateDestination,
};

/** @hime5 agent-effect-plugins.shared.directories-fields Fields of a permission change that adds or removes working directories. */
const directoriesFields = {
  directories: Schema.Array(Schema.String),
  destination: PermissionUpdateDestination,
};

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

export const SessionCronSummary = Schema.Struct({
  id: Schema.String,
  schedule: Schema.String,
  recurring: Schema.Boolean,
  prompt: Schema.String,
}) satisfies Decodes<SdkSessionCronSummary>;

export const ElicitationAction = Schema.Literals(["accept", "decline", "cancel"]);

export const ElicitationMode = Schema.Literals(["form", "url"]);

export const JsonObject = Schema.Record(Schema.String, Schema.Unknown);

export const CompactTrigger = Schema.Literals(["manual", "auto"]);

export const OptionalString = Schema.optionalKey(Schema.String);

export const OptionalFinite = Schema.optionalKey(Schema.Finite);
