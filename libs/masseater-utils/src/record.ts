import { Record as RecordSchema, String as StringSchema, Unknown, is } from "effect/Schema";

export const isRecord = is(RecordSchema(StringSchema, Unknown));
