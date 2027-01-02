import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { integer } from "fast-check";

import { once } from "./once.ts";

/** @hime5 quinvaro.test.once.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.once.start */
const START = 0;

/** @hime5 quinvaro.test.once.initial-made */
const INITIAL_MADE = 0;

/** @hime5 quinvaro.test.once.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.once.step */
const STEP = 1;

/** @hime5 quinvaro.test.once.made-value */
const MADE_VALUE = 1;

/** @hime5 quinvaro.test.once.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.once.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.once.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.once.outcome */
interface Outcome {
  readonly made: number;
  readonly values: readonly number[];
}

const onceSpec = (calls: number): Outcome => {
  const values: number[] = [];
  for (let index = START; index < calls; index += STEP) {
    values.push(MADE_VALUE);
  }
  return { made: Math.min(calls, MADE_VALUE), values };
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
    let made = INITIAL_MADE;
    const value = once(() => {
      made += STEP;
      return made;
    });
    const values: number[] = [];
    for (let index = START; index < plan; index += STEP) {
      values.push(value());
    }
    observe(RESULT_CHECKPOINT, { made, values });
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "once makes one value", observedResult(observations), expected) ??
    pass,
});
