import { Array as Arr, Predicate, Record as Rec, pipe } from "effect";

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
