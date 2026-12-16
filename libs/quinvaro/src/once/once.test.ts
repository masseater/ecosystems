import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { integer } from "fast-check";

import { once } from "./once.ts";

/** @hime5 quinvaro.test.once.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.once.zero */
const ZERO = 0;

/** @hime5 quinvaro.test.once.one */
const ONE = 1;

/** @hime5 quinvaro.test.once.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 quinvaro.test.once.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.once.result */
const RESULT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT };
};

/** @hime5 quinvaro.test.once.outcome */
interface Outcome {
  readonly made: number;
  readonly values: readonly number[];
}

const onceSpec = (calls: number): Outcome => {
  const values: number[] = [];
  for (let index = ZERO; index < calls; index += ONE) {
    values.push(ONE);
  }
  return { made: Math.min(calls, ONE), values };
};

oracleProperty({
  id: "quinvaro.once",
  owns: ["src/once/once.ts#once"],
  law: {
    statement:
      "once calls make at most once, on the first call, and every call returns the value of that first call.",
    authority: AUTHORITY,
    limits: "Evaluated on 0 to 6 calls of one made function.",
  },
  histories: {
    arbitrary: integer({ min: 0, max: 6 }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => onceSpec(plan),
  driver: (plan, observe) => {
    let made = ZERO;
    const value = once(() => {
      made += ONE;
      return made;
    });
    const values: number[] = [];
    for (let index = ZERO; index < plan; index += ONE) {
      values.push(value());
    }
    observe(RESULT, { made, values });
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "once makes one value", observedResult(observations), expected) ?? pass,
});
