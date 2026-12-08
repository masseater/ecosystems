import { Schema } from "effect";

/** Base for the error raised when a file is not UTF-8. */
const taggedError = Schema.TaggedError;

export class NotUtf8Error extends taggedError<NotUtf8Error, { readonly brand: unique symbol }>()(
  "NotUtf8Error",
  { path: Schema.String },
) {}

/** Turns a cause into a linter's own error with a message. */
export type FailWith<Failure> = (message: string) => (cause: unknown) => Failure;
