import { Schema } from "effect";

const taggedError = Schema.TaggedError;

export class ObservabilityDenied extends taggedError<
  ObservabilityDenied,
  { readonly brand: unique symbol }
>()("ObservabilityDenied", { message: Schema.String }) {}
