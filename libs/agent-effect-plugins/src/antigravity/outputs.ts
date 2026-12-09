import { Schema } from "effect";

import { PERMISSION_DECISION } from "#/claude/index.ts";

/** @hime5 agent-effect-plugins.antigravity-outputs.optional-string */
const OptionalString = Schema.optionalKey(Schema.String);

/** @hime5 agent-effect-plugins.antigravity-outputs.system-step */
const SystemStep = Schema.Struct({
  systemMessage: Schema.Struct({ systemMessage: Schema.String }),
});

/** @hime5 agent-effect-plugins.antigravity-outputs.error-step */
const ErrorStep = Schema.Struct({
  errorMessage: Schema.Struct({ userMessage: Schema.String }),
});

/** @hime5 agent-effect-plugins.antigravity-outputs.inject-steps */
const InjectSteps = Schema.Union([SystemStep, ErrorStep]).pipe(Schema.Array, Schema.optionalKey);

/** @hime5 agent-effect-plugins.antigravity-outputs.output-schema */
export const AntigravityOutputSchema = Schema.Struct({
  injectSteps: InjectSteps,
  terminationBehavior: Schema.Literals(["terminate", ""]).pipe(Schema.optionalKey),
  decision: Schema.Literals([
    PERMISSION_DECISION.allow,
    PERMISSION_DECISION.deny,
    PERMISSION_DECISION.ask,
    PERMISSION_DECISION.continue,
  ]).pipe(Schema.optionalKey),
  reason: OptionalString,
});

export type AntigravityOutput = typeof AntigravityOutputSchema.Type;
