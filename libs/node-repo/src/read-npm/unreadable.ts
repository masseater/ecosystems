import { Schema } from "effect";

const taggedError = Schema.TaggedError;

export class PackageJsonUnreadable extends taggedError<
  PackageJsonUnreadable,
  { readonly brand: unique symbol }
>()("PackageJsonUnreadable", { path: Schema.String, reason: Schema.String }) {}
