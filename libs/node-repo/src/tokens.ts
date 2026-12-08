import { Array as Arr, Number as Num, Option, String as Str, pipe } from "effect";

import { groupOf } from "./match-groups.ts";

/** @hime5 node-repo.tokens.pieces */
const PIECES = /(?<alpha>[A-Za-z]+)|(?<digits>\d+)|(?<other>[^\sA-Za-z\d])/gu;

/** @hime5 node-repo.tokens.digits-per-token */
const DIGITS_PER_TOKEN = 2;

/** @hime5 node-repo.tokens.letters-per-token */
const LETTERS_PER_TOKEN = 6;

/** @hime5 node-repo.tokens.symbol-tokens */
const SYMBOL_TOKENS = 0.9;

/** @hime5 node-repo.tokens.one */
const ONE = 1;

const pieceTokens = (match: RegExpMatchArray): number =>
  pipe(
    groupOf("digits")(match),
    Option.map((digits) => Str.length(digits) / DIGITS_PER_TOKEN),
    Option.orElse(() =>
      Option.map(
        groupOf("alpha")(match),
        (alpha) => ONE + Math.floor((Str.length(alpha) - ONE) / LETTERS_PER_TOKEN),
      ),
    ),
    Option.getOrElse(() => SYMBOL_TOKENS),
  );

const matchesOf = (pattern: RegExp, text: string): readonly RegExpMatchArray[] =>
  Arr.fromIterable(Str.matchAll(pattern)(text));

export const estimateTokens = (text: string): number => {
  const pieces = pipe(matchesOf(PIECES, text), Arr.map(pieceTokens));
  return Math.ceil(Num.sumAll(pieces));
};
