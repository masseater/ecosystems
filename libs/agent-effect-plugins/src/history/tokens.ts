import { Option, String as Str } from "effect";

/** @hime5 agent-effect-plugins.history-tokens.none */
const NONE = 0;

/** @hime5 agent-effect-plugins.history-tokens.tenths */
const TENTHS = 10;

/** @hime5 agent-effect-plugins.history-tokens.digit-tenths */
const DIGIT_TENTHS = 5;

/** @hime5 agent-effect-plugins.history-tokens.symbol-tenths */
const SYMBOL_TENTHS = 9;

/** @hime5 agent-effect-plugins.history-tokens.word */
const WORD = /[A-Za-z]+/gu;

/** @hime5 agent-effect-plugins.history-tokens.word-overflow */
const WORD_OVERFLOW = /[A-Za-z]{6}(?=[A-Za-z])/gu;

/** @hime5 agent-effect-plugins.history-tokens.digit */
const DIGIT = /[0-9]/gu;

/** @hime5 agent-effect-plugins.history-tokens.symbol */
const SYMBOL = /[^A-Za-z0-9\s]/gu;

const countOf = (pattern: RegExp, text: string): number =>
  Option.match(Str.match(pattern)(text), { onNone: () => NONE, onSome: (found) => found.length });

export const estimateTokens = (text: string): number => {
  const words = countOf(WORD, text) + countOf(WORD_OVERFLOW, text);
  const digits = countOf(DIGIT, text) * DIGIT_TENTHS;
  const symbols = countOf(SYMBOL, text) * SYMBOL_TENTHS;
  return Math.ceil(words + (digits + symbols) / TENTHS);
};
