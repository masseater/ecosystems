import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { descendants, fieldOf, fieldsOf } from "#/presets/syntax/index.ts";

import { literalOf } from "./command-name.ts";

/** @hime5 fu4.options.end-of-flags */
const END_OF_FLAGS = "--";

/** @hime5 fu4.options.long-prefix-length */
const LONG_PREFIX = 2;

/** @hime5 fu4.options.short-prefix-length */
const SHORT_PREFIX = 1;

/** @hime5 fu4.options.name-count */
const NAME = 1;

const wordsOf = (command: SyntaxNode): readonly string[] =>
  pipe(
    [...Option.toArray(fieldOf("name")(command)), ...fieldsOf("argument")(command)],
    Arr.flatMap((word) => Option.toArray(literalOf(word))),
  );

const lettersOf = (flag: string): readonly string[] => {
  if (Str.startsWith(END_OF_FLAGS)(flag)) {
    return [Str.slice(LONG_PREFIX)(flag)];
  }
  return Str.split("")(Str.slice(SHORT_PREFIX)(flag));
};

const flagsOf = (words: readonly string[]): readonly string[] =>
  pipe(
    Arr.drop(words, NAME),
    Arr.takeWhile((word) => word !== END_OF_FLAGS),
    Arr.filter(Str.startsWith("-")),
    Arr.flatMap(lettersOf),
  );

const setsOption =
  (long: string, short: string) =>
  (words: readonly string[]): boolean => {
    const flags = flagsOf(words);
    const named = Arr.contains(words, long);
    const [name = ""] = words;
    if (name === "set") {
      return (named && Arr.contains(flags, "o")) || Arr.contains(flags, short);
    }
    if (name === "shopt") {
      return named && Arr.contains(flags, "s");
    }
    return false;
  };

export const hasAllexport = (root: SyntaxNode): boolean =>
  pipe(
    descendants(root),
    Arr.filter((node) => node.type === "command"),
    Arr.some((command) => setsOption("allexport", "a")(wordsOf(command))),
  );
