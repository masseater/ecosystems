import { Schema } from "effect";

/** @hime5 agent-effect-plugins.antigravity-hooks-file.command-handler */
const CommandHandler = Schema.Struct({
  type: Schema.Literal("command"),
  command: Schema.String,
  timeout: Schema.optionalKey(Schema.Finite),
});

export type AntigravityHandler = typeof CommandHandler.Type;

/** @hime5 agent-effect-plugins.antigravity-hooks-file.matched-handlers */
const MatchedHandlers = Schema.Struct({
  matcher: Schema.optionalKey(Schema.String),
  hooks: Schema.Array(CommandHandler),
});

export type AntigravityMatched = typeof MatchedHandlers.Type;

/** @hime5 agent-effect-plugins.antigravity-hooks-file.handlers */
const Handlers = Schema.Array(CommandHandler).pipe(Schema.optionalKey);

/** @hime5 agent-effect-plugins.antigravity-hooks-file.matched */
const Matched = Schema.Array(MatchedHandlers).pipe(Schema.optionalKey);

/** @hime5 agent-effect-plugins.antigravity-hooks-file.hook-group-schema */
export const AntigravityHookGroupSchema = Schema.Struct({
  enabled: Schema.optionalKey(Schema.Boolean),
  SessionStart: Handlers,
  PreToolUse: Matched,
  PostToolUse: Matched,
  PreInvocation: Handlers,
  PostInvocation: Handlers,
  Stop: Handlers,
});

export type AntigravityHookGroup = typeof AntigravityHookGroupSchema.Type;

/** @hime5 agent-effect-plugins.antigravity-hooks-file.hooks-file-schema */
export const AntigravityHooksFileSchema = Schema.Record(Schema.String, AntigravityHookGroupSchema);

export type AntigravityHooksFile = typeof AntigravityHooksFileSchema.Type;

/** @hime5 agent-effect-plugins.hooks-file.flat-event-by-name */
export const FLAT_EVENT = {
  SessionStart: "SessionStart",
  PreInvocation: "PreInvocation",
  PostInvocation: "PostInvocation",
  Stop: "Stop",
} as const;

/** @hime5 agent-effect-plugins.hooks-file.flat-events */
export const FLAT_EVENTS = [
  FLAT_EVENT.SessionStart,
  FLAT_EVENT.PreInvocation,
  FLAT_EVENT.PostInvocation,
  FLAT_EVENT.Stop,
] as const;

/** @hime5 agent-effect-plugins.hooks-file.tool-event-by-name */
export const TOOL_EVENT = { PreToolUse: "PreToolUse", PostToolUse: "PostToolUse" } as const;

/** @hime5 agent-effect-plugins.hooks-file.tool-events */
export const TOOL_EVENTS = [TOOL_EVENT.PreToolUse, TOOL_EVENT.PostToolUse] as const;

export type FlatEvent = (typeof FLAT_EVENTS)[number];

export type AntigravityToolEvent = (typeof TOOL_EVENTS)[number];

/** @hime5 agent-effect-plugins.hooks-file.antigravity-event */
export type AntigravityEvent = FlatEvent | AntigravityToolEvent;
