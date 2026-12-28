import { Array as Arr, Option, Predicate, Record as Rec, String as Str, pipe } from "effect";

/** @hime5 pnpm-files.as-npm-reads.keyword-separator */
const KEYWORD_SEPARATOR = /,\s+/u;

/** @hime5 pnpm-files.as-npm-reads.entry-of */
type EntryOf = (value: unknown) => Option.Option<unknown>;

const keywordsOf: EntryOf = (keywords) => {
  if (Predicate.isString(keywords)) {
    return Option.some(pipe(Str.split(KEYWORD_SEPARATOR)(keywords), Arr.filter(Str.isNonEmpty)));
  }
  return Option.some(keywords);
};

const settledField = (value: unknown, field: string): Option.Option<unknown> => {
  if (field === "main") {
    return Option.liftPredicate(value, Predicate.isString);
  }
  if (field === "keywords") {
    return keywordsOf(value);
  }
  return Option.some(value);
};

/** @internal */
export const asNpmReads = (content: unknown): unknown =>
  pipe(
    Option.liftPredicate(content, Predicate.isObject),
    Option.map((fields) => pipe(fields, Rec.map(settledField), Rec.getSomes)),
    Option.getOrElse(() => content),
  );
