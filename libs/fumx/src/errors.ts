import { Schema } from "effect";

const taggedError = Schema.TaggedError;

export class LintError extends taggedError<LintError, { readonly brand: unique symbol }>()(
  "LintError",
  { message: Schema.String },
) {}

export const failedWith =
  (message: string) =>
  (cause: unknown): LintError =>
    LintError.make({ message: `${message}: ${String(cause)}` });
