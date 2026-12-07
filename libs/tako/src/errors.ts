import { Match, Predicate, Schema } from "effect";

/** Alias of the Schema tagged error constructor, so the error class extends a local name. */
const taggedError = Schema.TaggedError;

export class RenderError extends taggedError<RenderError, { readonly brand: unique symbol }>()(
  "RenderError",
  { message: Schema.String },
) {}

/** Extracts a readable message from an unknown failure cause. */
const messageOf = (cause: unknown): string =>
  Match.value(cause).pipe(
    Match.when(Predicate.isError, (failure): string => failure.message),
    Match.orElse(String),
  );

/** Wraps any thrown cause as a figure rendering failure with its message. */
export const failWith = (cause: unknown): RenderError =>
  RenderError.make({ message: messageOf(cause) });
