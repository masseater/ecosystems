import { Schema } from "effect";

/**
 * Alias of the Schema tagged error constructor used to declare the failure of reading a document.
 */
const taggedError = Schema.TaggedError;

export class ReadError extends taggedError<ReadError, { readonly brand: unique symbol }>()(
  "ReadError",
  {
    reason: Schema.String,
  },
) {}

/** Wraps whatever a reader threw into a failure that keeps only its message. */
export const readErrorOf = (cause: unknown): ReadError => ReadError.make({ reason: String(cause) });
