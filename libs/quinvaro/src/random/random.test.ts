import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { constantFrom, integer, oneof, record } from "fast-check";

import { lehmer } from "./random.ts";

/** @hime5 quinvaro.test.random.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.random.stuck-state */
const STUCK_STATE = 0;

/** @hime5 quinvaro.test.random.start */
const START = 0;

/** @hime5 quinvaro.test.random.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.random.fallback-state */
const FALLBACK_STATE = 1;

/** @hime5 quinvaro.test.random.step */
const STEP = 1;

/** @hime5 quinvaro.test.random.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.random.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.random.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.random.modulus */
const MODULUS = 2_147_483_647n;

/** @hime5 quinvaro.test.random.multiplier */
const MULTIPLIER = 16_807n;

/** @hime5 quinvaro.test.random.edge-seeds */
const EDGE_SEEDS: readonly number[] = [STUCK_STATE, Number(MODULUS), -Number(MODULUS)];

/** @hime5 quinvaro.test.random.seed-arb */
const seedArb = oneof(constantFrom(...EDGE_SEEDS), integer());

const drawsSpec = (seed: number, count: number): readonly number[] => {
  const draws: number[] = [];
  let state = ((BigInt(seed) % MODULUS) + MODULUS) % MODULUS;
  if (state === BigInt(STUCK_STATE)) {
    state = BigInt(FALLBACK_STATE);
  }
  for (let index = START; index < count; index += STEP) {
    state = (state * MULTIPLIER) % MODULUS;
    draws.push(Number(state) / Number(MODULUS));
  }
  return draws;
};

oracleProperty({
  id: "quinvaro.lehmer",
  owns: ["src/random/random.ts#lehmer"],
  law: {
    statement:
      "lehmer draws the Park-Miller sequence: each state is the previous one times 16807 modulo 2^31-1, divided by the modulus. A seed outside 1 to 2^31-2 is brought into it, so the sequence never stays at one value.",
    authority: AUTHORITY,
    limits: "Evaluated on seeds from -2^31 to 2^31 and up to 20 draws.",
  },
  histories: {
    arbitrary: record({
      seed: seedArb,
      count: integer({ min: 0, max: 20 }),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => drawsSpec(plan.seed, plan.count),
  driver: (plan, observe) => {
    const draw = lehmer(plan.seed);
    const draws: number[] = [];
    for (let index = START; index < plan.count; index += STEP) {
      draws.push(draw());
    }
    observe(RESULT_CHECKPOINT, draws);
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "lehmer sequence", observedResult(observations), expected) ?? pass,
});
