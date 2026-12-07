import { Schema } from "effect";

const taggedError = Schema.TaggedError;

export class ForwardFailed extends taggedError<ForwardFailed, { readonly brand: unique symbol }>()(
  "ForwardFailed",
  { message: Schema.String },
) {}
