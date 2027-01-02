import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr } from "effect";
import { array, constantFrom } from "fast-check";

import { escapeAttribute } from "./html.ts";

/** @hime5 quinvaro.test.html.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.html.start */
const START = 0;

/** @hime5 quinvaro.test.html.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.html.step */
const STEP = 1;

/** @hime5 quinvaro.test.html.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.html.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.html.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.html.chars */
const CHARS: readonly string[] = ["a", "&", '"', "<", ">", "'", " "];

/** @hime5 quinvaro.test.html.replacements */
const REPLACEMENTS: ReadonlyMap<string, string> = new Map([
  ["&", "&amp;"],
  ['"', "&quot;"],
  ["<", "&lt;"],
]);

const escapeSpec = (chars: readonly string[]): string => {
  let escaped = "";
  for (let index = START; index < chars.length; index += STEP) {
    const char = chars[index] ?? "";
    escaped += REPLACEMENTS.get(char) ?? char;
  }
  return escaped;
};

oracleProperty({
  id: "quinvaro.escape-attribute",
  owns: ["src/html/html.ts#escapeAttribute"],
  law: {
    statement:
      "escapeAttribute replaces each ampersand, double quote and less-than sign with its entity and keeps every other character.",
    authority: AUTHORITY,
    limits: "Evaluated on short strings of letters, spaces, quotes and angle brackets.",
  },
  histories: {
    arbitrary: array(constantFrom(...CHARS), { maxLength: 12 }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => escapeSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, escapeAttribute(Arr.join(plan, "")));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "escapeAttribute escapes", observedResult(observations), expected) ??
    pass,
});
