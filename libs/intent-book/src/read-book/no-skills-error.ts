import { Schema } from "effect";

/**
 * Local alias of the Effect tagged error constructor, used to declare the failure of a book with no
 * skills.
 */
const taggedError = Schema.TaggedError;

export class NoSkillsError extends taggedError<NoSkillsError, { readonly brand: unique symbol }>()(
  "NoSkillsError",
  { directory: Schema.String },
) {}
