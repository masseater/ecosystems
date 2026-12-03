import { Record, Schema } from "effect";

import { PermissionUpdate } from "#/entities/hook-input/index.ts";
import type { HookEvent } from "#/entities/hook-input/index.ts";

const JsonObject = Schema.Record(Schema.String, Schema.Unknown);

const PermissionDecision = Schema.Literals(["allow", "deny", "ask", "defer"]);

const specific = <Name extends HookEvent, Fields extends Schema.Struct.Fields>(
  name: Name,
  fields: Fields,
): Schema.Struct<{ readonly hookEventName: Schema.Literal<Name> } & Fields> =>
  Schema.Struct({ hookEventName: Schema.Literal(name), ...fields });

const OptionalString = Schema.optionalKey(Schema.String);

const OptionalBoolean = Schema.optionalKey(Schema.Boolean);

const OptionalUnknown = Schema.optionalKey(Schema.Unknown);

const OptionalObject = JsonObject.pipe(Schema.optionalKey);

const AllowRequest = Schema.Struct({
  behavior: Schema.Literal("allow"),
  updatedInput: OptionalObject,
  updatedPermissions: PermissionUpdate.pipe(Schema.Array, Schema.optionalKey),
});

const DenyRequest = Schema.Struct({
  behavior: Schema.Literal("deny"),
  message: OptionalString,
  interrupt: OptionalBoolean,
});

const context = { additionalContext: OptionalString };

const watch = { watchPaths: Schema.String.pipe(Schema.Array, Schema.optionalKey) };

const elicitation = {
  action: Schema.Literals(["accept", "decline", "cancel"]).pipe(Schema.optionalKey),
  content: OptionalObject,
};

const OptionalDecision = PermissionDecision.pipe(Schema.optionalKey);

/** The event-specific part of a hook's answer, keyed by the events that have one. */
export const HookSpecificOutputs = {
  PreToolUse: specific("PreToolUse", {
    permissionDecision: OptionalDecision,
    permissionDecisionReason: OptionalString,
    updatedInput: OptionalObject,
    ...context,
  }),
  PostToolUse: specific("PostToolUse", {
    ...context,
    classifierContext: OptionalString,
    updatedToolOutput: OptionalUnknown,
    updatedMCPToolOutput: OptionalUnknown,
  }),
  PostToolUseFailure: specific("PostToolUseFailure", context),
  PostToolBatch: specific("PostToolBatch", context),
  Notification: specific("Notification", context),
  UserPromptSubmit: specific("UserPromptSubmit", {
    ...context,
    sessionTitle: OptionalString,
    suppressOriginalPrompt: OptionalBoolean,
  }),
  UserPromptExpansion: specific("UserPromptExpansion", {
    ...context,
    suppressOriginalPrompt: OptionalBoolean,
  }),
  SessionStart: specific("SessionStart", {
    ...context,
    ...watch,
    initialUserMessage: OptionalString,
    sessionTitle: OptionalString,
    reloadSkills: OptionalBoolean,
  }),
  Setup: specific("Setup", context),
  Stop: specific("Stop", context),
  SubagentStart: specific("SubagentStart", context),
  SubagentStop: specific("SubagentStop", context),
  PreModelSwitch: specific("PreModelSwitch", {
    permissionDecision: Schema.Literals(["allow", "deny", "ask"]).pipe(Schema.optionalKey),
    permissionDecisionReason: OptionalString,
  }),
  PostModelSwitch: specific("PostModelSwitch", context),
  PermissionRequest: specific("PermissionRequest", {
    decision: Schema.Union([AllowRequest, DenyRequest]),
  }),
  PermissionDenied: specific("PermissionDenied", { retry: OptionalBoolean }),
  Elicitation: specific("Elicitation", elicitation),
  ElicitationResult: specific("ElicitationResult", elicitation),
  CwdChanged: specific("CwdChanged", watch),
  FileChanged: specific("FileChanged", watch),
  WorktreeCreate: specific("WorktreeCreate", { worktreePath: Schema.String }),
  MessageDisplay: specific("MessageDisplay", {
    displayContent: OptionalString,
  }),
  PreSkillShellCommand: specific("PreSkillShellCommand", {
    permissionDecision: OptionalDecision,
    permissionDecisionReason: OptionalString,
    updatedInput: OptionalObject,
  }),
};

/** An event whose answer has an event-specific part. */
export type SpecificEvent = keyof typeof HookSpecificOutputs;

const commonFields = {
  continue: OptionalBoolean,
  suppressOutput: OptionalBoolean,
  stopReason: OptionalString,
  decision: Schema.Literals(["approve", "block"]).pipe(Schema.optionalKey),
  systemMessage: OptionalString,
  terminalSequence: OptionalString,
  reason: OptionalString,
};

/** The answer a hook writes to stdout, for any event. */
export const HookOutputSchema = Schema.Struct({
  ...commonFields,
  hookSpecificOutput: Schema.Union(Record.values(HookSpecificOutputs)).pipe(Schema.optionalKey),
});

/** The fields every answer may carry, whatever the event. */
export type CommonOutput = Schema.Struct<typeof commonFields>["Type"];

/** The event-specific part of any answer. */
export type AnySpecificOutput = (typeof HookSpecificOutputs)[SpecificEvent]["Type"];

/** The event-specific part of the answer to the event; never for an event without one. */
export type HookSpecificOutput<Event extends HookEvent> = Extract<
  AnySpecificOutput,
  { readonly hookEventName: Event }
>;

/** The answer a hook gives to the event. */
export type HookOutput<Event extends HookEvent> = CommonOutput & {
  readonly hookSpecificOutput?: HookSpecificOutput<Event>;
};
