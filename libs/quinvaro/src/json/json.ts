import { Array as Arr, Option, Predicate, Record as Rec, Schema, pipe } from "effect";

const encodeJson = Schema.encodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

export const toJson = (value: unknown): string =>
  Option.getOrElse(encodeJson(value), () => String(value));

export const stringsIn = (value: unknown): readonly string[] => {
  if (Predicate.isString(value)) {
    return [value];
  }
  if (Arr.isArray(value)) {
    return pipe(value, Arr.flatMap(stringsIn));
  }
  if (Predicate.isObject(value)) {
    return pipe(Rec.values({ ...value }), Arr.flatMap(stringsIn));
  }
  return [];
};
