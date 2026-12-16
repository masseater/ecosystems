import { Array as Arr, Option, String as Str, pipe } from "effect";

/** @hime5 node-repo.shell-words.first-character */
const FIRST_CHARACTER = 0;

const isNameStart = (char: string): boolean =>
  (char >= "a" && char <= "z") || (char >= "A" && char <= "Z") || char === "_";

const isNameCharacter = (char: string): boolean =>
  isNameStart(char) || (char >= "0" && char <= "9");

export const isShellAssignment = (word: string): boolean =>
  pipe(
    Str.indexOf("=")(word),
    Option.map((equals) => Arr.fromIterable(Str.slice(FIRST_CHARACTER, equals)(word))),
    Option.exists(
      Arr.matchLeft({
        onEmpty: () => false,
        onNonEmpty: (first, rest) => isNameStart(first) && pipe(rest, Arr.every(isNameCharacter)),
      }),
    ),
  );
