import { Schema } from "effect";

/** @hime5 agent-effect-plugins.antigravity-inputs.optional-string */
const OptionalString = Schema.optionalKey(Schema.String);

/** @hime5 agent-effect-plugins.antigravity-inputs.optional-boolean */
const OptionalBoolean = Schema.optionalKey(Schema.Boolean);

/** @hime5 agent-effect-plugins.antigravity-inputs.tool-call */
export const AntigravityToolCall = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  args: Schema.Record(Schema.String, Schema.Unknown).pipe(Schema.optionalKey),
});

/** @hime5 agent-effect-plugins.antigravity-inputs.input-schema */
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

export type AntigravityInput = typeof AntigravityInputSchema.Type;

/** @hime5 agent-effect-plugins.antigravity-inputs.event-call */
const EventCall = Schema.Struct({ hookEventName: Schema.String });

export const isAntigravityInput = Schema.is(EventCall);
