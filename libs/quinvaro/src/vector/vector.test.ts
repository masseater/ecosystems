import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, pipe } from "effect";
import { array, integer, record } from "fast-check";

import { dot, normalize } from "./vector.ts";

/** @hime5 quinvaro.test.vector.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.vector.zero */
const ZERO = 0;

/** @hime5 quinvaro.test.vector.one */
const ONE = 1;

/** @hime5 quinvaro.test.vector.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 quinvaro.test.vector.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.vector.result */
const RESULT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT };
};

/** @hime5 quinvaro.test.vector.tolerance */
const TOLERANCE = 1e-9;

/** @hime5 quinvaro.test.vector.max-length */
const MAX_LENGTH = 6;

/** @hime5 quinvaro.test.vector.entry */
const entry = integer({ min: -50, max: 50 });

/** @hime5 quinvaro.test.vector.pair */
const pair = array(record({ left: entry, right: entry }), { maxLength: MAX_LENGTH });

/** @hime5 quinvaro.test.vector.unit-check */
interface UnitCheck {
  readonly zero: boolean;
  readonly unit: boolean;
  readonly sameDirection: boolean;
}

const dotSpec = (pairs: readonly { readonly left: number; readonly right: number }[]): number => {
  let total = ZERO;
  for (const { left, right } of pairs) {
    total += left * right;
  }
  return total;
};

const isZero = (vector: readonly number[]): boolean => {
  for (const value of vector) {
    if (value !== ZERO) {
      return false;
    }
  }
  return true;
};

const unitSpec = (vector: readonly number[]): UnitCheck => {
  const zero = isZero(vector);
  return { zero, unit: !zero, sameDirection: true };
};

const unitOf = (vector: readonly number[], normalized: readonly number[]): UnitCheck => {
  let squares = ZERO;
  let sameDirection = normalized.length === vector.length;
  for (let index = ZERO; index < normalized.length; index += ONE) {
    const value = normalized[index] ?? ZERO;
    const original = vector[index] ?? ZERO;
    squares += value * value;
    sameDirection &&= Math.sign(value) === Math.sign(original);
  }
  return {
    zero: isZero(normalized),
    unit: Math.abs(Math.sqrt(squares) - ONE) < TOLERANCE,
    sameDirection,
  };
};

oracleProperty({
  id: "quinvaro.dot",
  owns: ["src/vector/vector.ts#dot"],
  law: {
    statement:
      "dot is the sum of the products of the entries at the same index, in both call forms.",
    authority: AUTHORITY,
    limits: "Evaluated on integer vectors of the same length up to 6, whose sums are exact.",
  },
  histories: {
    arbitrary: pair,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => ({ data: dotSpec(plan), dual: dotSpec(plan) }),
  driver: (plan, observe) => {
    const left = pipe(
      plan,
      Arr.map((entries) => entries.left),
    );
    const right = pipe(
      plan,
      Arr.map((entries) => entries.right),
    );
    observe(RESULT, { data: dot(left, right), dual: dot(right)(left) });
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "dot sums products", observedResult(observations), expected) ?? pass,
});

oracleProperty({
  id: "quinvaro.normalize",
  owns: ["src/vector/vector.ts#normalize"],
  law: {
    statement:
      "normalize keeps a zero vector unchanged and scales any other vector to length 1 without changing the sign of an entry.",
    authority: AUTHORITY,
    limits: "Evaluated on integer vectors up to length 6, with a tolerance of 1e-9 on the length.",
  },
  histories: {
    arbitrary: array(entry, { maxLength: MAX_LENGTH }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => unitSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT, unitOf(plan, normalize(plan)));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "normalize scales to unit length", observedResult(observations), expected) ??
    pass,
});
