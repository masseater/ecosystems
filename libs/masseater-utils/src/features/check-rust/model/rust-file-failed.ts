import { Schema } from "effect";

const taggedError = Schema.TaggedError;

export class RustFileFailed extends taggedError<
  RustFileFailed,
  { readonly brand: unique symbol }
>()("RustFileFailed", { message: Schema.String }) {}
