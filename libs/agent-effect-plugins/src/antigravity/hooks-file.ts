import { Schema } from "effect";

const CommandHandler = Schema.Struct({
  type: Schema.Literal("command"),
  command: Schema.String,
  timeout: Schema.optionalKey(Schema.Finite),
});

export type AntigravityHandler = typeof CommandHandler.Type;

const MatchedHandlers = Schema.Struct({
  matcher: Schema.optionalKey(Schema.String),
  hooks: Schema.Array(CommandHandler),
});

export type AntigravityMatched = typeof MatchedHandlers.Type;

const Handlers = Schema.Array(CommandHandler).pipe(Schema.optionalKey);

const Matched = Schema.Array(MatchedHandlers).pipe(Schema.optionalKey);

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

export const AntigravityHooksFileSchema = Schema.Record(Schema.String, AntigravityHookGroupSchema);

export type AntigravityHooksFile = typeof AntigravityHooksFileSchema.Type;

/** @hime5 agent-effect-plugins.hooks-file.flat-event-by-name Antigravity events without tool matchers keyed by themselves, so a hook names its event rather than spelling it. */
export const FLAT_EVENT = {
  SessionStart: "SessionStart",
  PreInvocation: "PreInvocation",
  PostInvocation: "PostInvocation",
  Stop: "Stop",
} as const;

/** @hime5 agent-effect-plugins.hooks-file.flat-events Antigravity events that fire without a tool and so take plain command lists. */
export const FLAT_EVENTS = [
  FLAT_EVENT.SessionStart,
  FLAT_EVENT.PreInvocation,
  FLAT_EVENT.PostInvocation,
  FLAT_EVENT.Stop,
] as const;

/** @hime5 agent-effect-plugins.hooks-file.tool-event-by-name Antigravity tool-call events keyed by themselves, so a hook names its event rather than spelling it. */
export const TOOL_EVENT = { PreToolUse: "PreToolUse", PostToolUse: "PostToolUse" } as const;

/** @hime5 agent-effect-plugins.hooks-file.tool-events Antigravity events that fire around a tool call and so take matcher groups. */
export const TOOL_EVENTS = [TOOL_EVENT.PreToolUse, TOOL_EVENT.PostToolUse] as const;

export type FlatEvent = (typeof FLAT_EVENTS)[number];

export type AntigravityToolEvent = (typeof TOOL_EVENTS)[number];

export type AntigravityEvent = FlatEvent | AntigravityToolEvent;
