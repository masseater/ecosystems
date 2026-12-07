import { Option, Schema } from "effect";

/** Writes any value as JSON text, if it can be written. */
const encodeJson = Schema.encodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/** Writes a value as JSON text for messages, falling back to its plain string form. */
export const toJson = (value: unknown): string =>
  Option.getOrElse(encodeJson(value), () => String(value));
