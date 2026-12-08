import { Schema } from "effect";

/**
 * Alias of the schema error constructor so the failure class can extend it under a lint-friendly
 * name.
 */
const taggedError = Schema.TaggedError;

export class JudgeError extends taggedError<JudgeError, { readonly brand: unique symbol }>()(
  "JudgeError",
  {
    reason: Schema.String,
  },
) {}
