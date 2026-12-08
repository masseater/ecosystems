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

const JsonObject = Schema.Record(Schema.String, Schema.Unknown);

const PermissionDecision = Schema.Literals([...PermissionBehavior.literals, "defer"]);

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

/** @hime5 agent-effect-plugins.outputs.context-fields Answer field that adds text to the model's context, shared by many events. */
const context = { additionalContext: OptionalString };

/** @hime5 agent-effect-plugins.outputs.watch-fields Answer field listing paths Claude Code should watch for changes. */
const watch = { watchPaths: Schema.String.pipe(Schema.Array, Schema.optionalKey) };

/** @hime5 agent-effect-plugins.outputs.elicitation-fields Answer fields that accept, decline or cancel an MCP elicitation and fill in its content. */
const elicitation = {
  action: ElicitationAction.pipe(Schema.optionalKey),
  content: OptionalObject,
};

const OptionalDecision = PermissionDecision.pipe(Schema.optionalKey);

/** @hime5 agent-effect-plugins.outputs.hook-specific-outputs Encoders for the event-specific part of each hook answer, checked against the SDK's output types. */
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

export type SpecificEvent = keyof typeof HookSpecificOutputs;

/** @hime5 agent-effect-plugins.outputs.common-fields Answer fields every hook event accepts, such as stopping Claude, hiding output or blocking with a reason. */
const commonFields = {
  continue: OptionalBoolean,
  suppressOutput: OptionalBoolean,
  stopReason: OptionalString,
  decision: Schema.Literals(["approve", "block"]).pipe(Schema.optionalKey),
  systemMessage: OptionalString,
  terminalSequence: OptionalString,
  reason: OptionalString,
};

export const HookOutputSchema = Schema.Struct({
  ...commonFields,
  hookSpecificOutput: Schema.Union(Record.values(HookSpecificOutputs)).pipe(Schema.optionalKey),
});

export type CommonOutput = Schema.Struct<typeof commonFields>["Type"];

export type AnySpecificOutput = (typeof HookSpecificOutputs)[SpecificEvent]["Type"];

export type HookSpecificOutput<Event extends HookEvent> = Extract<
  AnySpecificOutput,
  { readonly hookEventName: Event }
>;

export type HookOutput<Event extends HookEvent> = CommonOutput & {
  readonly hookSpecificOutput?: HookSpecificOutput<Event>;
};
