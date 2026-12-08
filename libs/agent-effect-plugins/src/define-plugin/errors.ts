import { Schema } from "effect";

/**
 * Local alias for the Schema error class factory used to declare failures of plugin definitions.
 */
const taggedError = Schema.TaggedError;

export class HookOutsidePlugin extends taggedError<
  HookOutsidePlugin,
  { readonly brand: unique symbol }
>()("HookOutsidePlugin", { hook: Schema.String, root: Schema.String }) {}
