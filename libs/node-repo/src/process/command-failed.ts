import { Schema } from "effect";

const taggedError = Schema.TaggedError;

export class CommandFailed extends taggedError<CommandFailed, { readonly brand: unique symbol }>()(
  "CommandFailed",
  {
    command: Schema.String,
    code: Schema.Int,
    output: Schema.String,
    message: Schema.String,
  },
) {}
