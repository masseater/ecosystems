import { Schema } from "effect";

/** Base for the error raised when pnpm files cannot be read. */
const taggedError = Schema.TaggedError;

export class PnpmUnreadable extends taggedError<
  PnpmUnreadable,
  { readonly brand: unique symbol }
>()("PnpmUnreadable", { root: Schema.String, reason: Schema.String }) {}
