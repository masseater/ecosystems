import { Schema } from "effect";

/** Base for the error raised when a manifest cannot be read. */
const taggedError = Schema.TaggedError;

export class PackageJsonUnreadable extends taggedError<
  PackageJsonUnreadable,
  { readonly brand: unique symbol }
>()("PackageJsonUnreadable", { path: Schema.String, reason: Schema.String }) {}
