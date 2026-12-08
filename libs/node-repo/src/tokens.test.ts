import { describe, expect, it } from "vite-plus/test";

import { estimateTokens } from "./tokens.ts";

/** @hime5 node-repo.test.tokens.empty Expected estimate for an empty text. */
const EMPTY = 0;

/** @hime5 node-repo.test.tokens.word-and-digits Expected estimate for a short word and four digits, one for the word and two for the digits. */
const WORD_AND_DIGITS = 3;

/** @hime5 node-repo.test.tokens.long-word Expected estimate for a thirteen-letter word at one token per six letters, rounded up. */
const LONG_WORD = 3;

describe("estimateTokens", () => {
  it("counts a word as one token per six letters and digits as one per two", () => {
    expect([
      estimateTokens(""),
      estimateTokens("word 1234"),
      estimateTokens("abcdefghijklm"),
    ]).toStrictEqual([EMPTY, WORD_AND_DIGITS, LONG_WORD]);
  });
});
