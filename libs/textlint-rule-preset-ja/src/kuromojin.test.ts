import { Array as Arr, Effect, Option, pipe } from "effect";
import { expect, it } from "vite-plus/test";

import { getTokenizer, tokenize } from "./kuromojin.ts";

/**
 * Classic tongue twister whose segmentation into morphemes shows the tokenizer splits repeated kana
 * correctly.
 * @hime5 textlint-rule-preset-ja.test.kuromojin.sample
 */
const SAMPLE = "すもももももももものうち";

/**
 * Index of the second token, a particle in the sample and the space in the emoji sentence.
 * @hime5 textlint-rule-preset-ja.test.kuromojin.second
 */
const SECOND = 1;

/**
 * Index of the third token, the particle after the emoji and space.
 * @hime5 textlint-rule-preset-ja.test.kuromojin.third
 */
const THIRD = 2;

/**
 * Position of the particle in UTF-16 units, counting the emoji as two units and the space as one.
 * @hime5 textlint-rule-preset-ja.test.kuromojin.after-emoji-and-space
 */
const AFTER_EMOJI_AND_SPACE = 4;

it("tokenize splits Japanese into kuromoji-shaped morphemes", () =>
  Effect.runPromise(
    Effect.gen(function* splitsSample() {
      const tokens = yield* Effect.promise(() => tokenize(SAMPLE));

      expect(
        pipe(
          tokens,
          Arr.map((token) => token.surface_form),
        ),
      ).toStrictEqual(["すもも", "も", "もも", "も", "もも", "の", "うち"]);
      expect(Arr.get(tokens, SECOND)).toStrictEqual(
        Option.some(
          expect.objectContaining({ pos: "助詞", pos_detail_1: "係助詞", word_position: 4 }),
        ),
      );
    }),
  ));

it("getTokenizer tokenizes a sentence synchronously", () =>
  Effect.runPromise(
    Effect.gen(function* splitsNegation() {
      const tokenizer = yield* Effect.promise(() => getTokenizer());

      expect(Arr.last(tokenizer.tokenizeForSentence("走らない"))).toStrictEqual(
        Option.some(
          expect.objectContaining({
            surface_form: "ない",
            basic_form: "ない",
            conjugated_type: "特殊・ナイ",
          }),
        ),
      );
    }),
  ));

it("unknown words carry no reading", () =>
  Effect.runPromise(
    Effect.gen(function* readsUnknown() {
      const tokens = yield* Effect.promise(() => tokenize("masseater"));
      const first = pipe(Arr.head(tokens), Option.getOrThrow);

      expect(first).toMatchObject({ word_type: "UNKNOWN", basic_form: "*" });
      expect("reading" in first).toBe(false);
    }),
  ));

it("counts positions in UTF-16 units and keeps spaces", () =>
  Effect.runPromise(
    Effect.gen(function* keepsSpaces() {
      const tokens = yield* Effect.promise(() => tokenize("🍣 を食べる"));

      expect(Arr.get(tokens, SECOND)).toStrictEqual(
        Option.some(expect.objectContaining({ surface_form: " ", pos_detail_1: "空白" })),
      );
      expect(Arr.get(tokens, THIRD)).toStrictEqual(
        Option.some(
          expect.objectContaining({ surface_form: "を", word_position: AFTER_EMOJI_AND_SPACE }),
        ),
      );
    }),
  ));
