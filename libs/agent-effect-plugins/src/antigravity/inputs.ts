import { Schema } from "effect";

/** Text field an Antigravity hook payload may leave out. */
const OptionalString = Schema.optionalKey(Schema.String);

/** Flag an Antigravity hook payload may leave out. */
const OptionalBoolean = Schema.optionalKey(Schema.Boolean);

/** One call of a tool that Antigravity reports to a hook, with its id, tool name and arguments. */
export const AntigravityToolCall = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  args: Schema.Record(Schema.String, Schema.Unknown).pipe(Schema.optionalKey),
});

/**
 * JSON that Antigravity sends on stdin to a hook command, with the event, conversation, workspace
 * and tool call details.
 */
export const AntigravityInputSchema = Schema.Struct({
  hookEventName: Schema.String,
  conversationId: OptionalString,
  workspacePaths: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  transcriptPath: OptionalString,
  artifactDirectoryPath: OptionalString,
  modelName: OptionalString,
  lastUserInput: OptionalString,
  cwd: OptionalString,
  toolCall: AntigravityToolCall.pipe(Schema.optionalKey),
  stepIdx: Schema.optionalKey(Schema.Finite),
  error: OptionalString,
  invocationNum: Schema.optionalKey(Schema.Finite),
  initialNumSteps: Schema.optionalKey(Schema.Finite),
  executionNum: Schema.optionalKey(Schema.Finite),
  terminationReason: OptionalString,
  fullyIdle: OptionalBoolean,
  continuationActive: OptionalBoolean,
});

/** Decoded payload an Antigravity hook receives for one event. */
export type AntigravityInput = typeof AntigravityInputSchema.Type;

/** Minimal shape that marks a payload as coming from Antigravity: it names the hook event. */
const EventCall = Schema.Struct({ hookEventName: Schema.String });

/**
 * Tells whether a hook payload was sent by Antigravity, so a shared hook can pick the right
 * decoder.
 */
export const isAntigravityInput = Schema.is(EventCall);
