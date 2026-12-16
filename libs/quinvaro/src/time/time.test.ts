import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Number as Num, String as Str } from "effect";
import { double } from "fast-check";

import { clock, preciseClock } from "./time.ts";

/** @hime5 quinvaro.test.time.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.time.zero */
const ZERO = 0;

/** @hime5 quinvaro.test.time.one */
const ONE = 1;

/** @hime5 quinvaro.test.time.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 quinvaro.test.time.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.time.result */
const RESULT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT };
};

/** @hime5 quinvaro.test.time.minute */
const MINUTE = 60;

/** @hime5 quinvaro.test.time.tenths */
const TENTHS = 10;

/** @hime5 quinvaro.test.time.two */
const TWO = 2;

/** @hime5 quinvaro.test.time.clocks */
interface Clocks {
  readonly plain: string;
  readonly precise: string;
}

const clockSpec = (seconds: number): Clocks => {
  let total = ZERO;
  let tenths = ZERO;
  if (seconds > ZERO) {
    total = Math.floor(seconds);
    tenths = Math.floor(seconds * TENTHS) - total * TENTHS;
  }
  const minutes = Math.floor(total / MINUTE);
  const rest = total - minutes * MINUTE;
  const plain = `${minutes}:${Str.padStart(TWO, "0")(`${rest}`)}`;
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
      Num.round(value, ONE),
    ),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => clockSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT, { plain: clock(plan), precise: preciseClock(plan) });
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "clock text", observedResult(observations), expected) ?? pass,
});
