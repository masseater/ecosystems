import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Effect, Record as Rec, pipe } from "effect";
import { array, constantFrom } from "fast-check";

import { getTokenizer, tokenize } from "./kuromojin.ts";

/** @hime5 textlint-rule-preset-ja.test.kuromojin.runs */
const RUNS = 100;

/** @hime5 textlint-rule-preset-ja.test.kuromojin.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 textlint-rule-preset-ja.test.kuromojin.step */
const STEP = 1;

/** @hime5 textlint-rule-preset-ja.test.kuromojin.from-end */
const FROM_END = 1;

/** @hime5 textlint-rule-preset-ja.test.kuromojin.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 textlint-rule-preset-ja.test.kuromojin.authority */
const AUTHORITY = "https://github.com/azu/kuromojin and the IPADIC dictionary";

/** @hime5 textlint-rule-preset-ja.test.kuromojin.result-checkpoint */
const RESULT_CHECKPOINT = "result";

/** @hime5 textlint-rule-preset-ja.test.kuromojin.pieces */
const PIECES = [
  "すもも",
  "を食べる",
  "走らない",
  " ",
  "\uFEFF",
  "🍣",
  "masseater",
  "。",
  "\n",
  "1",
] as const;

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 textlint-rule-preset-ja.test.kuromojin.cover */
interface Cover {
  readonly text: string;
  readonly misplaced: readonly string[];
}

/** @hime5 textlint-rule-preset-ja.test.kuromojin.placed */
interface Placed {
  readonly surface_form: string;
  readonly word_position: number;
}

const coverOf = (tokens: readonly Placed[]): Cover => {
  const misplaced: string[] = [];
  let text = "";
  for (const { surface_form, word_position } of tokens) {
    if (word_position !== text.length + STEP) {
      misplaced.push(surface_form);
    }
    text += surface_form;
  }
  return { text, misplaced };
};

const featuresOf = (
  tokens: readonly object[],
  named: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> => {
  const features: Record<string, unknown> = {};
  for (const token of tokens.slice(-FROM_END)) {
    const values: Readonly<Record<string, unknown>> = { ...token, hasReading: "reading" in token };
    for (const name of Rec.keys(named)) {
      features[name] = values[name];
    }
  }
  return features;
};

oracleProperty({
  id: "textlint-rule-preset-ja.kuromojin.cover",
  owns: ["src/kuromojin.ts#tokenize"],
  law: {
    statement:
      "The morphemes of tokenize, joined in order, are the text itself with its spaces, and each word_position is the 1-based UTF-16 offset of its morpheme.",
    authority: AUTHORITY,
    limits:
      "Evaluated on texts of up to 8 pieces of Japanese, Latin, an emoji, white space and a zero width no-break space.",
  },
  histories: {
    arbitrary: array(constantFrom(...PIECES), { maxLength: 8 }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (pieces: readonly string[]): Cover => ({
    text: pipe(pieces, Arr.join("")),
    misplaced: [],
  }),
  driver: (pieces: readonly string[], observe) =>
    Effect.runPromise(
      Effect.gen(function* coversText() {
        const tokens = yield* Effect.promise(() => tokenize(pipe(pieces, Arr.join(""))));
        observe(RESULT_CHECKPOINT, coverOf(tokens));
      }),
    ),
  check: (_pieces, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "the morphemes cover the text",
      observedResult(observations),
      expected,
    ) ?? pass,
});

/** @hime5 textlint-rule-preset-ja.test.kuromojin.known-word */
interface KnownWord {
  readonly text: string;
  readonly surfaces: readonly string[];
  readonly last: Readonly<Record<string, unknown>>;
}

/** @hime5 textlint-rule-preset-ja.test.kuromojin.known-words */
const KNOWN_WORDS: readonly KnownWord[] = [
  {
    text: "すもももももももものうち",
    surfaces: ["すもも", "も", "もも", "も", "もも", "の", "うち"],
    last: { pos: "名詞", pos_detail_1: "非自立", hasReading: true },
  },
  {
    text: "すもも",
    surfaces: ["すもも"],
    last: { pos: "名詞", pos_detail_1: "一般", hasReading: true },
  },
  {
    text: "すももも",
    surfaces: ["すもも", "も"],
    last: { pos: "助詞", pos_detail_1: "係助詞", hasReading: true },
  },
  {
    text: "走らない",
    surfaces: ["走ら", "ない"],
    last: { basic_form: "ない", conjugated_type: "特殊・ナイ", hasReading: true },
  },
  {
    text: "masseater",
    surfaces: ["masseater"],
    last: { word_type: "UNKNOWN", basic_form: "*", hasReading: false },
  },
  {
    text: "🍣 ",
    surfaces: ["🍣", " "],
    last: { pos_detail_1: "空白" },
  },
];

/** @hime5 textlint-rule-preset-ja.test.kuromojin.known-words-arbitrary */
const knownWords = constantFrom(...KNOWN_WORDS);

oracleProperty({
  id: "textlint-rule-preset-ja.kuromojin.known-words",
  owns: ["src/kuromojin.ts#getTokenizer"],
  law: {
    statement:
      "The tokenizer splits a known text into the morphemes of IPADIC and gives the last one its features in the shape of kuromoji, with no reading on an unknown word.",
    authority: AUTHORITY,
    limits: "Evaluated on six known texts.",
  },
  histories: { arbitrary: knownWords, runs: RUNS, fixedSeeds: FIXED_SEEDS },
  model: ({ surfaces, last }: KnownWord) => ({ surfaces, last }),
  driver: ({ text, last }: KnownWord, observe) =>
    Effect.runPromise(
      Effect.gen(function* splitsKnownText() {
        const tokenizer = yield* Effect.promise(() => getTokenizer());
        const tokens = tokenizer.tokenizeForSentence(text);
        const surfaces = pipe(
          tokens,
          Arr.map(({ surface_form }) => surface_form),
        );
        observe(RESULT_CHECKPOINT, { surfaces, last: featuresOf(tokens, last) });
      }),
    ),
  check: (_word, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "the morphemes are those of IPADIC",
      observedResult(observations),
      expected,
    ) ?? pass,
});
