import { Schema } from "effect";

/** Text field a hook reply to Antigravity may leave out. */
const OptionalString = Schema.optionalKey(Schema.String);

/** Step that injects a message for the model into the Antigravity conversation. */
const SystemStep = Schema.Struct({
  systemMessage: Schema.Struct({ systemMessage: Schema.String }),
});

/** Step that shows an error message to the user in Antigravity. */
const ErrorStep = Schema.Struct({
  errorMessage: Schema.Struct({ userMessage: Schema.String }),
});

/** Messages a hook asks Antigravity to add to the conversation, if any. */
const InjectSteps = Schema.Union([SystemStep, ErrorStep]).pipe(Schema.Array, Schema.optionalKey);

/**
 * JSON a hook command prints back to Antigravity: injected steps, whether to stop, a permission
 * decision and its reason.
 */
export const AntigravityOutputSchema = Schema.Struct({
  injectSteps: InjectSteps,
  terminationBehavior: Schema.Literals(["terminate", ""]).pipe(Schema.optionalKey),
  decision: Schema.Literals(["allow", "deny", "ask", "continue"]).pipe(Schema.optionalKey),
  reason: OptionalString,
});

/** Reply a hook gives Antigravity for one event. */
export type AntigravityOutput = typeof AntigravityOutputSchema.Type;
