import { Array as Arr, Option, String as Str, pipe } from "effect";

/** @hime5 dravonel.assignment.first-character */
const FIRST_CHARACTER = 0;

/** @hime5 dravonel.assignment.index-start */
const INDEX_START = "[";

/** @hime5 dravonel.assignment.append-sign */
const APPEND_SIGN = "+";

/** @hime5 dravonel.assignment.index-end */
const INDEX_END = "]";

const isNameStart = (char: string): boolean =>
  (char >= "a" && char <= "z") || (char >= "A" && char <= "Z") || char === "_";

const isNameCharacter = (char: string): boolean =>
  isNameStart(char) || (char >= "0" && char <= "9");

const isName = (text: string): boolean =>
  pipe(
    Arr.fromIterable(text),
    Arr.matchLeft({
      onEmpty: () => false,
      onNonEmpty: (first, rest) => isNameStart(first) && pipe(rest, Arr.every(isNameCharacter)),
    }),
  );

const beforeEquals = (word: string): Option.Option<string> =>
  pipe(
    Str.indexOf("=")(word),
    Option.map((equals) => Str.slice(FIRST_CHARACTER, equals)(word)),
  );

const withoutSuffix =
  (suffix: string) =>
  (text: string): string => {
    if (Str.endsWith(suffix)(text)) {
      return Str.slice(FIRST_CHARACTER, text.length - suffix.length)(text);
    }
    return text;
  };

const withoutIndex = (text: string): string =>
  pipe(
    Str.indexOf(INDEX_START)(text),
    Option.filter(() => Str.endsWith(INDEX_END)(text)),
    Option.match({
      onNone: () => text,
      onSome: (start) => Str.slice(FIRST_CHARACTER, start)(text),
    }),
  );

export const isShellAssignment = (word: string): boolean =>
  pipe(
    beforeEquals(word),
    Option.map(withoutSuffix(APPEND_SIGN)),
    Option.map(withoutIndex),
    Option.exists(isName),
  );

export const isEnvironmentAssignment = (word: string): boolean =>
  pipe(beforeEquals(word), Option.exists(Str.isNonEmpty));
