import { Record, Schema } from "effect";

import type {
  Decodes,
  CwdChangedHookSpecificOutput,
  ElicitationHookSpecificOutput,
  ElicitationResultHookSpecificOutput,
  FileChangedHookSpecificOutput,
  MessageDisplayHookSpecificOutput,
  NotificationHookSpecificOutput,
  PermissionDeniedHookSpecificOutput,
  PermissionRequestHookSpecificOutput,
  PostModelSwitchHookSpecificOutput,
  PostToolBatchHookSpecificOutput,
  PostToolUseFailureHookSpecificOutput,
  PostToolUseHookSpecificOutput,
  PreModelSwitchHookSpecificOutput,
  PreSkillShellCommandHookSpecificOutput,
  PreToolUseHookSpecificOutput,
  SessionStartHookSpecificOutput,
  SetupHookSpecificOutput,
  StopHookSpecificOutput,
  SubagentStartHookSpecificOutput,
  SubagentStopHookSpecificOutput,
  UserPromptExpansionHookSpecificOutput,
  UserPromptSubmitHookSpecificOutput,
  WorktreeCreateHookSpecificOutput,
} from "./decodes.ts";
import type { HookEvent } from "./events.ts";
import { ElicitationAction, PermissionBehavior, PermissionUpdate } from "./shared.ts";

/** Free-form JSON object, used for rewritten tool input and elicitation content. */
const JsonObject = Schema.Record(Schema.String, Schema.Unknown);

/** Verdict a pre-tool hook may give: allow, deny, ask, or defer to the normal permission flow. */
const PermissionDecision = Schema.Literals([...PermissionBehavior.literals, "defer"]);

/** Builds the event-specific part of a hook answer, tagged with the event it answers. */
const specific = <Name extends HookEvent, Fields extends Schema.Struct.Fields>(
  name: Name,
  fields: Fields,
): Schema.Struct<{ readonly hookEventName: Schema.Literal<Name> } & Fields> =>
  Schema.Struct({ hookEventName: Schema.Literal(name), ...fields });

/** Text field a hook answer may leave out. */
const OptionalString = Schema.optionalKey(Schema.String);

/** Flag a hook answer may leave out. */
const OptionalBoolean = Schema.optionalKey(Schema.Boolean);

/** Field of any shape a hook answer may leave out, such as a replaced tool result. */
const OptionalUnknown = Schema.optionalKey(Schema.Unknown);

/** JSON object field a hook answer may leave out. */
const OptionalObject = JsonObject.pipe(Schema.optionalKey);

/** Approval of a permission request, optionally rewriting the input or adding permission rules. */
const AllowRequest = Schema.Struct({
  behavior: Schema.Literal("allow"),
  updatedInput: OptionalObject,
  updatedPermissions: PermissionUpdate.pipe(Schema.Array, Schema.optionalKey),
});

/** Refusal of a permission request, with a message and whether to stop Claude. */
const DenyRequest = Schema.Struct({
  behavior: Schema.Literal("deny"),
  message: OptionalString,
  interrupt: OptionalBoolean,
});

/**
 * Answer field that adds text to the model's context, shared by many events.
 * @hime5 agent-effect-plugins.outputs.context-fields
 */
const context = { additionalContext: OptionalString };

/**
 * Answer field listing paths Claude Code should watch for changes.
 * @hime5 agent-effect-plugins.outputs.watch-fields
 */
const watch = { watchPaths: Schema.String.pipe(Schema.Array, Schema.optionalKey) };

/**
 * Answer fields that accept, decline or cancel an MCP elicitation and fill in its content.
 * @hime5 agent-effect-plugins.outputs.elicitation-fields
 */
const elicitation = {
  action: ElicitationAction.pipe(Schema.optionalKey),
  content: OptionalObject,
};

/** Permission verdict a pre-tool hook may leave out. */
const OptionalDecision = PermissionDecision.pipe(Schema.optionalKey);

/**
 * Encoders for the event-specific part of each hook answer, checked against the SDK's output types.
 * @hime5 agent-effect-plugins.outputs.hook-specific-outputs
 */
export const HookSpecificOutputs = {
  PreToolUse: specific("PreToolUse", {
    permissionDecision: OptionalDecision,
    permissionDecisionReason: OptionalString,
    updatedInput: OptionalObject,
    ...context,
  }) satisfies Decodes<PreToolUseHookSpecificOutput>,
  PostToolUse: specific("PostToolUse", {
    ...context,
    classifierContext: OptionalString,
    updatedToolOutput: OptionalUnknown,
    updatedMCPToolOutput: OptionalUnknown,
  }) satisfies Decodes<PostToolUseHookSpecificOutput>,
  PostToolUseFailure: specific(
    "PostToolUseFailure",
    context,
  ) satisfies Decodes<PostToolUseFailureHookSpecificOutput>,
  PostToolBatch: specific(
    "PostToolBatch",
    context,
  ) satisfies Decodes<PostToolBatchHookSpecificOutput>,
  Notification: specific("Notification", context) satisfies Decodes<NotificationHookSpecificOutput>,
  UserPromptSubmit: specific("UserPromptSubmit", {
    ...context,
    sessionTitle: OptionalString,
    suppressOriginalPrompt: OptionalBoolean,
  }) satisfies Decodes<UserPromptSubmitHookSpecificOutput>,
  UserPromptExpansion: specific("UserPromptExpansion", {
    ...context,
    suppressOriginalPrompt: OptionalBoolean,
  }) satisfies Decodes<UserPromptExpansionHookSpecificOutput>,
  SessionStart: specific("SessionStart", {
    ...context,
    ...watch,
    initialUserMessage: OptionalString,
    sessionTitle: OptionalString,
    reloadSkills: OptionalBoolean,
  }) satisfies Decodes<SessionStartHookSpecificOutput>,
  Setup: specific("Setup", context) satisfies Decodes<SetupHookSpecificOutput>,
  Stop: specific("Stop", context) satisfies Decodes<StopHookSpecificOutput>,
  SubagentStart: specific(
    "SubagentStart",
    context,
  ) satisfies Decodes<SubagentStartHookSpecificOutput>,
  SubagentStop: specific("SubagentStop", context) satisfies Decodes<SubagentStopHookSpecificOutput>,
  PreModelSwitch: specific("PreModelSwitch", {
    permissionDecision: PermissionBehavior.pipe(Schema.optionalKey),
    permissionDecisionReason: OptionalString,
  }) satisfies Decodes<PreModelSwitchHookSpecificOutput>,
  PostModelSwitch: specific(
    "PostModelSwitch",
    context,
  ) satisfies Decodes<PostModelSwitchHookSpecificOutput>,
  PermissionRequest: specific("PermissionRequest", {
    decision: Schema.Union([AllowRequest, DenyRequest]),
  }) satisfies Decodes<PermissionRequestHookSpecificOutput>,
  PermissionDenied: specific("PermissionDenied", {
    retry: OptionalBoolean,
  }) satisfies Decodes<PermissionDeniedHookSpecificOutput>,
  Elicitation: specific(
    "Elicitation",
    elicitation,
  ) satisfies Decodes<ElicitationHookSpecificOutput>,
  ElicitationResult: specific(
    "ElicitationResult",
    elicitation,
  ) satisfies Decodes<ElicitationResultHookSpecificOutput>,
  CwdChanged: specific("CwdChanged", watch) satisfies Decodes<CwdChangedHookSpecificOutput>,
  FileChanged: specific("FileChanged", watch) satisfies Decodes<FileChangedHookSpecificOutput>,
  WorktreeCreate: specific("WorktreeCreate", {
    worktreePath: Schema.String,
  }) satisfies Decodes<WorktreeCreateHookSpecificOutput>,
  MessageDisplay: specific("MessageDisplay", {
    displayContent: OptionalString,
  }) satisfies Decodes<MessageDisplayHookSpecificOutput>,
  PreSkillShellCommand: specific("PreSkillShellCommand", {
    permissionDecision: OptionalDecision,
    permissionDecisionReason: OptionalString,
    updatedInput: OptionalObject,
  }) satisfies Decodes<PreSkillShellCommandHookSpecificOutput>,
};

/** Hook events that have an event-specific answer part. */
export type SpecificEvent = keyof typeof HookSpecificOutputs;

/**
 * Answer fields every hook event accepts, such as stopping Claude, hiding output or blocking with a
 * reason.
 * @hime5 agent-effect-plugins.outputs.common-fields
 */
const commonFields = {
  continue: OptionalBoolean,
  suppressOutput: OptionalBoolean,
  stopReason: OptionalString,
  decision: Schema.Literals(["approve", "block"]).pipe(Schema.optionalKey),
  systemMessage: OptionalString,
  terminalSequence: OptionalString,
  reason: OptionalString,
};

/** Encoder for the whole JSON a hook writes to stdout. */
export const HookOutputSchema = Schema.Struct({
  ...commonFields,
  hookSpecificOutput: Schema.Union(Record.values(HookSpecificOutputs)).pipe(Schema.optionalKey),
});

/** Part of a hook answer every event accepts. */
export type CommonOutput = Schema.Struct<typeof commonFields>["Type"];

/** Event-specific answer part of any event. */
export type AnySpecificOutput = (typeof HookSpecificOutputs)[SpecificEvent]["Type"];

/** Event-specific answer part for one event. */
export type HookSpecificOutput<Event extends HookEvent> = Extract<
  AnySpecificOutput,
  { readonly hookEventName: Event }
>;

/** Full answer a hook gives for an event: the common fields plus that event's specific part. */
export type HookOutput<Event extends HookEvent> = CommonOutput & {
  readonly hookSpecificOutput?: HookSpecificOutput<Event>;
};
