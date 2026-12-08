import { Schema } from "effect";

/**
 * Schema factory for errors carrying a literal tag, bound locally so the stale-file error class can
 * extend it.
 */
const taggedError = Schema.TaggedError;

export class StaleRust extends taggedError<StaleRust, { readonly brand: unique symbol }>()(
  "StaleRust",
  { path: Schema.String, message: Schema.String },
) {}

/**
 * Builds the failure reported when a generated Rust file no longer matches its Effect Schema
 * source, telling the reader to regenerate it with effect2rs.
 */
export const staleRust = (path: string): StaleRust =>
  StaleRust.make({
    path,
    message: `${path} does not match the Effect Schema. Generate it again with effect2rs.`,
  });
