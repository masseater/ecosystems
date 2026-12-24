import { Schema } from "effect";

const taggedError = Schema.TaggedError;

export class UnsupportedSchema extends taggedError<
  UnsupportedSchema,
  { readonly brand: unique symbol }
>()("UnsupportedSchema", { path: Schema.String, reason: Schema.String }) {}

export const renamed = (name: string): UnsupportedSchema =>
  UnsupportedSchema.make({
    path: name,
    reason: "another schema has the same name, or a recursive schema has no identifier",
  });
