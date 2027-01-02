import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Option } from "effect";
import { array, constantFrom, double, integer, oneof } from "fast-check";

import { finiteOrZero, mean } from "./number.ts";

/** @hime5 quinvaro.test.number.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.number.fallback-number */
const FALLBACK_NUMBER = 0;

/** @hime5 quinvaro.test.number.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 quinvaro.test.number.initial-total */
const INITIAL_TOTAL = 0;

/** @hime5 quinvaro.test.number.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.number.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.number.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.number.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.number.special */
const special = constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY);

/** @hime5 quinvaro.test.number.any-double */
const anyDouble = oneof(special, double({ noNaN: true, noDefaultInfinity: true }));

const finiteSpec = (input: number): number => {
  if (
    Number.isNaN(input) ||
    input === Number.POSITIVE_INFINITY ||
    input === Number.NEGATIVE_INFINITY
  ) {
    return FALLBACK_NUMBER;
  }
  return input;
};

const meanSpec = (values: readonly number[]): readonly number[] => {
  if (values.length === EMPTY_LENGTH) {
    return [];
  }
  let total = INITIAL_TOTAL;
  for (const entry of values) {
    total += entry;
  }
  return [total / values.length];
};

oracleProperty({
  id: "quinvaro.finite-or-zero",
  owns: ["src/number/number.ts#finiteOrZero"],
  law: {
    statement: "finiteOrZero returns a finite number unchanged and 0 for NaN and both infinities.",
    authority: AUTHORITY,
    limits: "Evaluated on doubles and the three non-finite values.",
  },
  histories: {
    arbitrary: anyDouble,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => finiteSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, finiteOrZero(plan));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "finiteOrZero", observedResult(observations), expected) ?? pass,
});

oracleProperty({
  id: "quinvaro.mean",
  owns: ["src/number/number.ts#mean"],
  law: {
    statement:
      "mean is None for no values and otherwise the sum of the values divided by their count.",
    authority: AUTHORITY,
    limits: "Evaluated on arrays of up to 8 integers between -1000 and 1000, whose sums are exact.",
  },
  histories: {
    arbitrary: array(integer({ min: -1000, max: 1000 }), { maxLength: 8 }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => meanSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, Option.toArray(mean(plan)));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "mean averages", observedResult(observations), expected) ?? pass,
});
