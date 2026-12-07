import { Array as Arr, Number as Num, Option, String as Str, pipe } from "effect";

import { groupOf } from "./match-groups.ts";

/**
 * Splits text into runs of letters, runs of digits and single symbols.
 * @hime5 node-repo.tokens.pieces
 */
const PIECES = /(?<alpha>[A-Za-z]+)|(?<digits>\d+)|(?<other>[^\sA-Za-z\d])/gu;

/**
 * Digits a tokenizer packs into one token, on average.
 * @hime5 node-repo.tokens.digits-per-token
 */
const DIGITS_PER_TOKEN = 2;

/**
 * Letters a tokenizer packs into one token, on average.
 * @hime5 node-repo.tokens.letters-per-token
 */
const LETTERS_PER_TOKEN = 6;

/**
 * Tokens a symbol costs, on average.
 * @hime5 node-repo.tokens.symbol-tokens
 */
const SYMBOL_TOKENS = 0.9;

/**
 * Fewest tokens a word costs.
 * @hime5 node-repo.tokens.one
 */
const ONE = 1;

/** Estimates the tokens one run of letters, digits or a symbol costs. */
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

/** Lists every match of a pattern in a text. */
const matchesOf = (pattern: RegExp, text: string): readonly RegExpMatchArray[] =>
  Arr.fromIterable(Str.matchAll(pattern)(text));

/** Estimates how many tokens a text costs a model, without calling a tokenizer. */
export const estimateTokens = (text: string): number => {
  const pieces = pipe(matchesOf(PIECES, text), Arr.map(pieceTokens));
  return Math.ceil(Num.sumAll(pieces));
};
