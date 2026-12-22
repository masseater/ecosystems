import { Schema } from "effect";

const taggedError = Schema.TaggedError;

export class UnsupportedSchema extends taggedError<
  UnsupportedSchema,
  { readonly brand: unique symbol }
>()("UnsupportedSchema", { path: Schema.String, reason: Schema.String }) {}
