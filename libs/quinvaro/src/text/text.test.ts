import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, String as Str } from "effect";
import { array, boolean, constantFrom, integer, oneof, record, string } from "fast-check";

import {
  excerpt,
  japaneseLetterCount,
  lineStartAt,
  textBlocksOf,
  withoutLeadingNewline,
} from "./text.ts";

/** @hime5 quinvaro.test.text.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.text.initial-count */
const INITIAL_COUNT = 0;

/** @hime5 quinvaro.test.text.start */
const START = 0;

/** @hime5 quinvaro.test.text.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.text.lf-length */
const LF_LENGTH = 1;

/** @hime5 quinvaro.test.text.step */
const STEP = 1;

/** @hime5 quinvaro.test.text.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.text.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.text.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.text.body-chars */
const BODY_CHARS: readonly string[] = ["a", "b", " ", "\n", "\r", "あ"];

/** @hime5 quinvaro.test.text.body */
const body = array(constantFrom(...BODY_CHARS), { maxLength: 12 }).map((chars) =>
  Arr.join(chars, ""),
);

/** @hime5 quinvaro.test.text.malformed-excerpts */
const MALFORMED_EXCERPTS: readonly string[] = ["\uD800😀", "\uDC00😀a"];

/** @hime5 quinvaro.test.text.wide-body */
const wideBody = oneof(
  constantFrom(...MALFORMED_EXCERPTS),
  array(constantFrom(...BODY_CHARS, "😀"), { maxLength: 12 }).map((chars) => Arr.join(chars, "")),
);

/** @hime5 quinvaro.test.text.crlf-length */
const CRLF_LENGTH = 2;

/** @hime5 quinvaro.test.text.letters */
const LETTERS: readonly string[] = ["あ", "ア", "漢", "a", "1", " ", "。"];

/** @hime5 quinvaro.test.text.japanese */
const JAPANESE: ReadonlySet<string> = new Set(["あ", "ア", "漢"]);

const leadingSpec = (text: string): string => {
  if (Str.startsWith("\r\n")(text)) {
    return Str.slice(CRLF_LENGTH)(text);
  }
  if (Str.startsWith("\n")(text)) {
    return Str.slice(LF_LENGTH)(text);
  }
  return text;
};

const cutSpec = (line: string, max: number): string => {
  let cut = "";
  for (const char of line) {
    if (cut.length + char.length > max) {
      break;
    }
    cut += char;
  }
  return cut;
};

const excerptSpec = (text: string, max: number, firstLineOnly: boolean): string => {
  const lines = Str.split(Str.replaceAll("\r\n", "\n")(text), "\n");
  let line = Arr.join(lines, " ");
  if (firstLineOnly) {
    line = Arr.headNonEmpty(lines);
  }
  if (line.length <= max) {
    return line;
  }
  return `${cutSpec(line, max)}…`;
};

/** @hime5 quinvaro.test.text.block */
interface Block {
  readonly type: string;
  readonly text: unknown;
}

const blocksSpec = (blocks: readonly Block[]): string => {
  const texts: string[] = [];
  for (const block of blocks) {
    if (block.type === "text" && typeof block.text === "string") {
      texts.push(block.text);
    }
  }
  return Arr.join(texts, "\n");
};

const countSpec = (chars: readonly string[]): number => {
  let count = INITIAL_COUNT;
  for (const char of chars) {
    if (JAPANESE.has(char)) {
      count += STEP;
    }
  }
  return count;
};

/** @hime5 quinvaro.test.text.block-text */
const blockText = oneof(string({ maxLength: 4 }), integer());

/** @hime5 quinvaro.test.text.block-arb */
const blockArb = record({ type: constantFrom("text", "image", "tool_use"), text: blockText });

oracleProperty({
  id: "quinvaro.without-leading-newline",
  owns: ["src/text/text.ts#withoutLeadingNewline"],
  law: {
    statement:
      "withoutLeadingNewline removes one leading CRLF or LF and leaves any other text unchanged.",
    authority: AUTHORITY,
    limits:
      "Evaluated on short strings of letters, spaces, CR and LF with an optional newline in front.",
  },
  histories: {
    arbitrary: record({ prefix: constantFrom("", "\n", "\r\n", "\r", "\n\n"), rest: body }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => leadingSpec(`${plan.prefix}${plan.rest}`),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, withoutLeadingNewline(`${plan.prefix}${plan.rest}`));
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "withoutLeadingNewline drops one newline",
      observedResult(observations),
      expected,
    ) ?? pass,
});

oracleProperty({
  id: "quinvaro.excerpt",
  owns: ["src/text/text.ts#excerpt"],
  law: {
    statement:
      "excerpt joins lines with spaces, or keeps only the first line when asked, and cuts a line longer than max to the characters that fit into max UTF-16 units, never half of one, followed by an ellipsis.",
    authority: AUTHORITY,
    limits: "Evaluated on short multi-line strings and max from 0 to 8.",
  },
  histories: {
    arbitrary: record({
      text: wideBody,
      max: integer({ min: 0, max: 8 }),
      firstLineOnly: boolean(),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
    fixed: [
      {
        name: "high surrogate before an astral character at max 2",
        history: { text: "\uD800😀", max: 2, firstLineOnly: false },
      },
      {
        name: "high surrogate before an astral character at max 1",
        history: { text: "\uD800😀", max: 1, firstLineOnly: false },
      },
      {
        name: "low surrogate before an astral character at max 3",
        history: { text: "\uDC00😀a", max: 3, firstLineOnly: false },
      },
    ],
  },
  model: (plan) => excerptSpec(plan.text, plan.max, plan.firstLineOnly),
  driver: (plan, observe) => {
    const cut = excerpt({ max: plan.max, firstLineOnly: plan.firstLineOnly });
    observe(RESULT_CHECKPOINT, cut(plan.text));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "excerpt cuts long lines", observedResult(observations), expected) ??
    pass,
});

oracleProperty({
  id: "quinvaro.text-blocks-of",
  owns: ["src/text/text.ts#textBlocksOf"],
  law: {
    statement:
      "textBlocksOf joins with LF the text of every block whose type is text and whose text is a string, in order, and ignores every other block.",
    authority: AUTHORITY,
    limits: "Evaluated on arrays of objects with a type and a string or number text.",
  },
  histories: {
    arbitrary: array(blockArb, { maxLength: 6 }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => blocksSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, textBlocksOf(plan));
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "textBlocksOf keeps text blocks",
      observedResult(observations),
      expected,
    ) ?? pass,
});

oracleProperty({
  id: "quinvaro.japanese-letter-count",
  owns: ["src/text/text.ts#japaneseLetterCount"],
  law: {
    statement:
      "japaneseLetterCount counts the hiragana, katakana and kanji in the text and nothing else.",
    authority: AUTHORITY,
    limits:
      "Evaluated on strings made of a few Japanese letters, Latin letters, digits, spaces and punctuation.",
  },
  histories: {
    arbitrary: array(constantFrom(...LETTERS), { maxLength: 12 }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => countSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, japaneseLetterCount(Arr.join(plan, "")));
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "japaneseLetterCount counts Japanese letters",
      observedResult(observations),
      expected,
    ) ?? pass,
});

const lineStartSpec = (text: string, offset: number): number => {
  let start = START;
  for (const [index, char] of Arr.fromIterable(text).entries()) {
    if (index < offset && char === "\n") {
      start = index + STEP;
    }
  }
  return start;
};

oracleProperty({
  id: "quinvaro.line-start-at",
  owns: ["src/text/text.ts#lineStartAt"],
  law: {
    statement: "lineStartAt returns the offset right after the last newline before an offset.",
    authority: AUTHORITY,
    limits: "Evaluated on texts of up to 12 characters.",
  },
  histories: {
    arbitrary: record({ text: body, offset: integer({ min: 0, max: 12 }) }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => lineStartSpec(plan.text, plan.offset),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, lineStartAt(plan.text, plan.offset));
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "lineStartAt finds the line",
      observedResult(observations),
      expected,
    ) ?? pass,
});
