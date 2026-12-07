import { Schema } from "effect";

/** Alias of the Schema tagged error constructor the fu4 error class extends. */
const taggedError = Schema.TaggedError;

export class Fu4Error extends taggedError<Fu4Error, { readonly brand: unique symbol }>()(
  "Fu4Error",
  {
    message: Schema.String,
  },
) {}

/** Builds a fu4 error from a context message and the cause that went wrong. */
export const failedWith =
  (message: string) =>
  (cause: unknown): Fu4Error =>
    Fu4Error.make({ message: `${message}: ${String(cause)}` });
