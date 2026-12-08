import { Schema } from "effect";

/** Shell command Antigravity runs for a hook event, with an optional timeout. */
const CommandHandler = Schema.Struct({
  type: Schema.Literal("command"),
  command: Schema.String,
  timeout: Schema.optionalKey(Schema.Finite),
});

/** One hook command registered in an Antigravity hooks file. */
export type AntigravityHandler = typeof CommandHandler.Type;

/** Hook commands that run only for tools whose name the matcher selects. */
const MatchedHandlers = Schema.Struct({
  matcher: Schema.optionalKey(Schema.String),
  hooks: Schema.Array(CommandHandler),
});

/** Group of hook commands bound to a tool matcher in an Antigravity hooks file. */
export type AntigravityMatched = typeof MatchedHandlers.Type;

/** Commands an event without tools may list, if any. */
const Handlers = Schema.Array(CommandHandler).pipe(Schema.optionalKey);

/** Matcher groups a tool event may list, if any. */
const Matched = Schema.Array(MatchedHandlers).pipe(Schema.optionalKey);

/**
 * Settings of one plugin in an Antigravity hooks file: whether it is on and the commands for each
 * event.
 */
export const AntigravityHookGroupSchema = Schema.Struct({
  enabled: Schema.optionalKey(Schema.Boolean),
  SessionStart: Handlers,
  PreToolUse: Matched,
  PostToolUse: Matched,
  PreInvocation: Handlers,
  PostInvocation: Handlers,
  Stop: Handlers,
});

/** Hooks one plugin registers with Antigravity, keyed by event. */
export type AntigravityHookGroup = typeof AntigravityHookGroupSchema.Type;

/** Whole Antigravity hooks file, mapping each plugin name to its hook group. */
export const AntigravityHooksFileSchema = Schema.Record(Schema.String, AntigravityHookGroupSchema);

/** Decoded contents of an Antigravity hooks file. */
export type AntigravityHooksFile = typeof AntigravityHooksFileSchema.Type;

/**
 * Antigravity events without tool matchers keyed by themselves, so a hook names its event rather than spelling it.
 * @hime5 agent-effect-plugins.hooks-file.flat-event-by-name
 */
export const FLAT_EVENT = {
  SessionStart: "SessionStart",
  PreInvocation: "PreInvocation",
  PostInvocation: "PostInvocation",
  Stop: "Stop",
} as const;

/**
 * Antigravity events that fire without a tool and so take plain command lists.
 * @hime5 agent-effect-plugins.hooks-file.flat-events
 */
export const FLAT_EVENTS = [
  FLAT_EVENT.SessionStart,
  FLAT_EVENT.PreInvocation,
  FLAT_EVENT.PostInvocation,
  FLAT_EVENT.Stop,
] as const;

/**
 * Antigravity tool-call events keyed by themselves, so a hook names its event rather than spelling it.
 * @hime5 agent-effect-plugins.hooks-file.tool-event-by-name
 */
export const TOOL_EVENT = { PreToolUse: "PreToolUse", PostToolUse: "PostToolUse" } as const;

/**
 * Antigravity events that fire around a tool call and so take matcher groups.
 * @hime5 agent-effect-plugins.hooks-file.tool-events
 */
export const TOOL_EVENTS = [TOOL_EVENT.PreToolUse, TOOL_EVENT.PostToolUse] as const;

/** Antigravity event whose commands are not filtered by tool. */
export type FlatEvent = (typeof FLAT_EVENTS)[number];

/** Antigravity event whose commands are filtered by a tool matcher. */
export type AntigravityToolEvent = (typeof TOOL_EVENTS)[number];

/** Any event an Antigravity hook can be registered for. */
export type AntigravityEvent = FlatEvent | AntigravityToolEvent;
