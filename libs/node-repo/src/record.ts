import { Record as RecordSchema, String as StringSchema, Unknown, is } from "effect/Schema";

/** Tells whether a value is an object keyed by strings, such as parsed JSON. */
export const isRecord = is(RecordSchema(StringSchema, Unknown));
