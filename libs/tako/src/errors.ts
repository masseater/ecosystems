import { reasonOf } from "@r_masseater/quinvaro/cause";
import { Schema } from "effect";

const taggedError = Schema.TaggedError;

export class RenderError extends taggedError<RenderError, { readonly brand: unique symbol }>()(
  "RenderError",
  { message: Schema.String },
) {}

export const failWith = (cause: unknown): RenderError =>
  RenderError.make({ message: reasonOf(cause) });
