import { Schema } from "effect";

/** The fields Claude Code sends to every hook. */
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

/** The fields of every input. */
export type BaseFields = typeof baseFields;

/** The MCP server that a tool call went to. */
export const McpServerProvenance = Schema.Struct({ name: Schema.String, source: Schema.String });

const PermissionBehavior = Schema.Literals(["allow", "deny", "ask"]);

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

const rulesFields = {
  rules: Schema.Array(PermissionRuleValue),
  behavior: PermissionBehavior,
  destination: PermissionUpdateDestination,
};

const directoriesFields = {
  directories: Schema.Array(Schema.String),
  destination: PermissionUpdateDestination,
};

/** A change to the permission rules that a hook suggests or applies. */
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

/** A background task that is still running when Claude stops. */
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
});

/** A scheduled prompt of the session. */
export const SessionCronSummary = Schema.Struct({
  id: Schema.String,
  schedule: Schema.String,
  recurring: Schema.Boolean,
  prompt: Schema.String,
});

/** How an elicitation was answered. */
export const ElicitationAction = Schema.Literals(["accept", "decline", "cancel"]);

/** Whether an elicitation asks with a form or a URL. */
export const ElicitationMode = Schema.Literals(["form", "url"]);

/** A JSON object whose shape the hook does not know in advance. */
export const JsonObject = Schema.Record(Schema.String, Schema.Unknown);

/** Whether a compaction was asked for or happened by itself. */
export const CompactTrigger = Schema.Literals(["manual", "auto"]);

/** A string that may be missing from the input. */
export const OptionalString = Schema.optionalKey(Schema.String);

/** A number that may be missing from the input. */
export const OptionalFinite = Schema.optionalKey(Schema.Finite);
