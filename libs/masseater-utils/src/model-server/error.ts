import { Schema } from "effect";

const taggedError = Schema.TaggedError;

export class ModelServerError extends taggedError<
  ModelServerError,
  { readonly brand: unique symbol }
>()("ModelServerError", { message: Schema.String }) {}
