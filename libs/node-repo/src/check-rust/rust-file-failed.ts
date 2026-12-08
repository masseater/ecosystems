import { Schema } from "effect";

/**
 * Local alias of the Effect tagged error constructor, used to declare the failure of a Rust file
 * check.
 */
const taggedError = Schema.TaggedError;

export class RustFileFailed extends taggedError<
  RustFileFailed,
  { readonly brand: unique symbol }
>()("RustFileFailed", { message: Schema.String }) {}
