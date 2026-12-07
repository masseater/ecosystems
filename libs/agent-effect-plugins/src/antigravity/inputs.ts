import { Schema } from "effect";

const OptionalString = Schema.optionalKey(Schema.String);

const OptionalBoolean = Schema.optionalKey(Schema.Boolean);

export const AntigravityToolCall = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  args: Schema.Record(Schema.String, Schema.Unknown).pipe(Schema.optionalKey),
});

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

const EventCall = Schema.Struct({ hookEventName: Schema.String });

export const isAntigravityInput = Schema.is(EventCall);
