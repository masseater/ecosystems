import { Schema } from "effect";

/**
 * Local alias of the Schema tagged error constructor that the data generator's failure class
 * extends.
 */
const taggedError = Schema.TaggedError;

export class GenerateDataError extends taggedError<
  GenerateDataError,
  { readonly brand: unique symbol }
>()("GenerateDataError", {
  message: Schema.String,
}) {}

/**
 * Wraps any failure cause into a generator failure whose message names the step that went wrong.
 */
export const failedWith =
  (message: string) =>
  (cause: unknown): GenerateDataError =>
    GenerateDataError.make({ message: `${message}: ${String(cause)}` });
