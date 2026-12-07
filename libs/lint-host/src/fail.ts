import { Schema } from "effect";

const taggedError = Schema.TaggedError;

export class NotUtf8Error extends taggedError<NotUtf8Error, { readonly brand: unique symbol }>()(
  "NotUtf8Error",
  { path: Schema.String },
) {}

export type FailWith<Failure> = (message: string) => (cause: unknown) => Failure;
