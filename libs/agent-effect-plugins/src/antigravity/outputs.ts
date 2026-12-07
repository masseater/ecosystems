import { Schema } from "effect";

const OptionalString = Schema.optionalKey(Schema.String);

const SystemStep = Schema.Struct({
  systemMessage: Schema.Struct({ systemMessage: Schema.String }),
});

const ErrorStep = Schema.Struct({
  errorMessage: Schema.Struct({ userMessage: Schema.String }),
});

const InjectSteps = Schema.Union([SystemStep, ErrorStep]).pipe(Schema.Array, Schema.optionalKey);

export const AntigravityOutputSchema = Schema.Struct({
  injectSteps: InjectSteps,
  terminationBehavior: Schema.Literals(["terminate", ""]).pipe(Schema.optionalKey),
  decision: Schema.Literals(["allow", "deny", "ask", "continue"]).pipe(Schema.optionalKey),
  reason: OptionalString,
});

export type AntigravityOutput = typeof AntigravityOutputSchema.Type;
