import { Schema } from "effect";

const taggedError = Schema.TaggedError;

export class PnpmUnreadable extends taggedError<
  PnpmUnreadable,
  { readonly brand: unique symbol }
>()("PnpmUnreadable", { root: Schema.String, reason: Schema.String }) {}
