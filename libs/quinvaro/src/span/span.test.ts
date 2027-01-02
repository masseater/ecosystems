import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Option } from "effect";
import { integer, record } from "fast-check";

import { overlap, overlapLength } from "./span.ts";

/** @hime5 quinvaro.test.span.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.span.start */
const START = 0;

/** @hime5 quinvaro.test.span.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 quinvaro.test.span.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.span.step */
const STEP = 1;

/** @hime5 quinvaro.test.span.from-end */
const FROM_END = 1;

/** @hime5 quinvaro.test.span.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.span.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.span.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.span.span-arb */
const spanArb = record({
  start: integer({ min: 0, max: 20 }),
  length: integer({ min: 0, max: 10 }),
}).map(({ start, length }) => ({ start, end: start + length }));

/** @hime5 quinvaro.test.span.shared */
interface Shared {
  readonly spans: readonly { readonly start: number; readonly end: number }[];
  readonly length: number;
}

const sharedSpec = (
  left: { readonly start: number; readonly end: number },
  right: { readonly start: number; readonly end: number },
): Shared => {
  const points: number[] = [];
  for (let point = left.start; point < left.end; point += STEP) {
    if (point >= right.start && point < right.end) {
      points.push(point);
    }
  }
  const first = points[START];
  const last = points.at(-FROM_END);
  if (typeof first === "number" && typeof last === "number") {
    return { spans: [{ start: first, end: last + STEP }], length: points.length };
  }
  return { spans: [], length: EMPTY_LENGTH };
};

oracleProperty({
  id: "quinvaro.overlap",
  owns: ["src/span/span.ts#overlap", "src/span/span.ts#overlapLength"],
  law: {
    statement:
      "overlap is the span of the positions that both half-open spans hold, or nothing when they share none, and overlapLength is how many positions they share.",
    authority: AUTHORITY,
    limits: "Evaluated on spans starting at 0 to 20 with lengths 0 to 10.",
  },
  histories: {
    arbitrary: record({ left: spanArb, right: spanArb }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => sharedSpec(plan.left, plan.right),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, {
      spans: Option.toArray(overlap(plan.left, plan.right)),
      length: overlapLength(plan.left, plan.right),
    });
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "overlap shares positions",
      observedResult(observations),
      expected,
    ) ?? pass,
});
