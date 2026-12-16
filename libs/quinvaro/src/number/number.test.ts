import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Option } from "effect";
import { array, constantFrom, double, integer, oneof } from "fast-check";

import { finiteOrZero, mean } from "./number.ts";

/** @hime5 quinvaro.test.number.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.number.zero */
const ZERO = 0;

/** @hime5 quinvaro.test.number.one */
const ONE = 1;

/** @hime5 quinvaro.test.number.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 quinvaro.test.number.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.number.result */
const RESULT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT };
};

/** @hime5 quinvaro.test.number.special */
const special = constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY);

/** @hime5 quinvaro.test.number.value */
const value = oneof(special, double({ noNaN: true, noDefaultInfinity: true }));

const finiteSpec = (input: number): number => {
  if (
    Number.isNaN(input) ||
    input === Number.POSITIVE_INFINITY ||
    input === Number.NEGATIVE_INFINITY
  ) {
    return ZERO;
  }
  return input;
};

const meanSpec = (values: readonly number[]): readonly number[] => {
  if (values.length === ZERO) {
    return [];
  }
  let total = ZERO;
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
    arbitrary: value,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => finiteSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT, finiteOrZero(plan));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "finiteOrZero", observedResult(observations), expected) ?? pass,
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
    observe(RESULT, Option.toArray(mean(plan)));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "mean averages", observedResult(observations), expected) ?? pass,
});
