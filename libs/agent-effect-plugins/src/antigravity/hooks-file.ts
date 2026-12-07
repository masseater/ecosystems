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

export const FLAT_EVENTS = ["SessionStart", "PreInvocation", "PostInvocation", "Stop"] as const;

export const TOOL_EVENTS = ["PreToolUse", "PostToolUse"] as const;

export type FlatEvent = (typeof FLAT_EVENTS)[number];

export type AntigravityToolEvent = (typeof TOOL_EVENTS)[number];

export type AntigravityEvent = FlatEvent | AntigravityToolEvent;
