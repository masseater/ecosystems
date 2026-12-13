import { Schema } from "effect";

import type { Decodes, SdkBackgroundTaskSummary, SdkSessionCronSummary } from "./decodes.ts";

/** @hime5 agent-effect-plugins.shared.base-fields */
export const baseFields = {
  session_id: Schema.String,
  transcript_path: Schema.String,
  cwd: Schema.String,
  prompt_id: Schema.optionalKey(Schema.String),
  permission_mode: Schema.optionalKey(Schema.String),
  agent_id: Schema.optionalKey(Schema.String),
  agent_type: Schema.optionalKey(Schema.String),
  effort: Schema.Struct({ level: Schema.String }).pipe(Schema.optionalKey),
  model: Schema.optionalKey(Schema.String),
  context_window: Schema.Struct({ context_window_size: Schema.Finite }).pipe(Schema.optionalKey),
};

export type BaseFields = typeof baseFields;

/** @hime5 agent-effect-plugins.shared.mcp-server-provenance */
export const McpServerProvenance = Schema.Struct({ name: Schema.String, source: Schema.String });

/** @hime5 agent-effect-plugins.shared.permission-decision-by-name */
export const PERMISSION_DECISION = {
  allow: "allow",
  deny: "deny",
  ask: "ask",
  defer: "defer",
  continue: "continue",
} as const;

export const PermissionBehavior = Schema.Literals([
  PERMISSION_DECISION.allow,
  PERMISSION_DECISION.deny,
  PERMISSION_DECISION.ask,
]);

/** @hime5 agent-effect-plugins.shared.permission-update-destination */
const PermissionUpdateDestination = Schema.Literals([
  "userSettings",
  "projectSettings",
  "localSettings",
  "session",
  "cliArg",
]);

/** @hime5 agent-effect-plugins.shared.permission-mode */
const PermissionMode = Schema.Literals([
  "default",
  "acceptEdits",
  "bypassPermissions",
  "plan",
  "dontAsk",
  "auto",
]);

/** @hime5 agent-effect-plugins.shared.permission-rule-value */
const PermissionRuleValue = Schema.Struct({
  toolName: Schema.String,
  ruleContent: Schema.optionalKey(Schema.String),
});

/** @hime5 agent-effect-plugins.shared.rules-fields */
const rulesFields = {
  rules: Schema.Array(PermissionRuleValue),
  behavior: PermissionBehavior,
  destination: PermissionUpdateDestination,
};

/** @hime5 agent-effect-plugins.shared.directories-fields */
const directoriesFields = {
  directories: Schema.Array(Schema.String),
  destination: PermissionUpdateDestination,
};

/** @hime5 agent-effect-plugins.shared.permission-update */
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

/** @hime5 agent-effect-plugins.shared.elicitation-action */
export const ElicitationAction = Schema.Literals(["accept", "decline", "cancel"]);

/** @hime5 agent-effect-plugins.shared.elicitation-mode */
export const ElicitationMode = Schema.Literals(["form", "url"]);

/** @hime5 agent-effect-plugins.shared.json-object */
export const JsonObject = Schema.Record(Schema.String, Schema.Unknown);

/** @hime5 agent-effect-plugins.shared.compact-trigger */
export const CompactTrigger = Schema.Literals(["manual", "auto"]);

/** @hime5 agent-effect-plugins.shared.optional-string */
export const OptionalString = Schema.optionalKey(Schema.String);

/** @hime5 agent-effect-plugins.shared.optional-finite */
export const OptionalFinite = Schema.optionalKey(Schema.Finite);
