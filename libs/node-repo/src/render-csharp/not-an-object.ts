import { Schema } from "effect";

/**
 * Local alias of the Effect tagged error constructor, used to declare the failure raised when a
 * schema is not an object.
 */
const taggedError = Schema.TaggedError;

export class NotAnObject extends taggedError<NotAnObject, { readonly brand: unique symbol }>()(
  "NotAnObject",
  { root: Schema.String },
) {}
