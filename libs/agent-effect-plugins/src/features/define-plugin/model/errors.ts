import { Schema } from "effect";

const taggedError = Schema.TaggedError;

export class HookOutsidePlugin extends taggedError<
  HookOutsidePlugin,
  { readonly brand: unique symbol }
>()("HookOutsidePlugin", { hook: Schema.String, root: Schema.String }) {}
