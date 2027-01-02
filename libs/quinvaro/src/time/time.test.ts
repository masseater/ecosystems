import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Number as Num, String as Str } from "effect";
import { double } from "fast-check";

import { clock, preciseClock } from "./time.ts";

/** @hime5 quinvaro.test.time.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.time.initial-total */
const INITIAL_TOTAL = 0;

/** @hime5 quinvaro.test.time.initial-tenths */
const INITIAL_TENTHS = 0;

/** @hime5 quinvaro.test.time.no-time */
const NO_TIME = 0;

/** @hime5 quinvaro.test.time.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.time.decimal-places */
const DECIMAL_PLACES = 1;

/** @hime5 quinvaro.test.time.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.time.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.time.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.time.minute */
const MINUTE = 60;

/** @hime5 quinvaro.test.time.tenths */
const TENTHS = 10;

/** @hime5 quinvaro.test.time.seconds-width */
const SECONDS_WIDTH = 2;

/** @hime5 quinvaro.test.time.clocks */
interface Clocks {
  readonly plain: string;
  readonly precise: string;
}

const clockSpec = (seconds: number): Clocks => {
  let total = INITIAL_TOTAL;
  let tenths = INITIAL_TENTHS;
  if (seconds > NO_TIME) {
    total = Math.floor(seconds);
    tenths = Math.floor(seconds * TENTHS) - total * TENTHS;
  }
  const minutes = Math.floor(total / MINUTE);
  const rest = total - minutes * MINUTE;
  const plain = `${minutes}:${Str.padStart(SECONDS_WIDTH, "0")(`${rest}`)}`;
  return { plain, precise: `${plain}.${tenths}` };
};

oracleProperty({
  id: "quinvaro.clock",
  owns: ["src/time/time.ts#clock", "src/time/time.ts#preciseClock"],
  law: {
    statement:
      "clock writes whole minutes and two-digit seconds of a non-negative duration, preciseClock adds the tenths, and both treat a negative duration as zero.",
    authority: AUTHORITY,
    limits: "Evaluated on durations from -100 to 10000 seconds with at most one decimal digit.",
  },
  histories: {
    arbitrary: double({ min: -100, max: 10_000, noNaN: true }).map((value) =>
      Num.round(value, DECIMAL_PLACES),
    ),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => clockSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, { plain: clock(plan), precise: preciseClock(plan) });
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "clock text", observedResult(observations), expected) ?? pass,
});
