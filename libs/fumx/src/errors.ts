import { Schema } from "effect";

/** Local alias of the Effect tagged error constructor that the lint failure class extends. */
const taggedError = Schema.TaggedError;

export class LintError extends taggedError<LintError, { readonly brand: unique symbol }>()(
  "LintError",
  { message: Schema.String },
) {}

/**
 * Wraps an unknown cause into a lint failure whose message starts with what was being attempted.
 */
export const failedWith =
  (message: string) =>
  (cause: unknown): LintError =>
    LintError.make({ message: `${message}: ${String(cause)}` });
