import { describe, expect, it } from "vite-plus/test";

import { estimateTokens } from "./tokens.ts";

const EMPTY = 0;
const WORD_AND_DIGITS = 3;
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
