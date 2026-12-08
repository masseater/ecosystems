import { Schema } from "effect";

/**
 * Base for schema-tagged errors, aliased so the error class can extend it under lint rules about
 * call expressions in extends clauses.
 */
const taggedError = Schema.TaggedError;

export class ModelServerError extends taggedError<
  ModelServerError,
  { readonly brand: unique symbol }
>()("ModelServerError", { message: Schema.String }) {}
