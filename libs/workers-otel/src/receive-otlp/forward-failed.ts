import { Schema } from "effect";

/**
 * Base for the error class below, taken into a constant so the class extends a plain identifier.
 */
const taggedError = Schema.TaggedError;

export class ForwardFailed extends taggedError<ForwardFailed, { readonly brand: unique symbol }>()(
  "ForwardFailed",
  { message: Schema.String },
) {}
