import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Predicate, Record as Rec } from "effect";
import { jsonValue } from "fast-check";

import { stringsIn } from "./json.ts";

/** @hime5 quinvaro.test.json.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.json.zero */
const ZERO = 0;

/** @hime5 quinvaro.test.json.one */
const ONE = 1;

/** @hime5 quinvaro.test.json.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 quinvaro.test.json.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.json.result */
const RESULT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT };
};

const stringsSpec = (value: unknown): readonly string[] => {
  const found: string[] = [];
  const pending: unknown[] = [value];
  while (pending.length > ZERO) {
    const next = pending.shift();
    if (Predicate.isString(next)) {
      found.push(next);
    } else if (Arr.isArray(next)) {
      pending.unshift(...next);
    } else if (Predicate.isObject(next)) {
      pending.unshift(...Rec.values({ ...next }));
    }
  }
  return found;
};

oracleProperty({
  id: "quinvaro.strings-in",
  owns: ["src/json/json.ts#stringsIn"],
  law: {
    statement:
      "stringsIn returns every string inside a JSON value, depth first in the order of arrays and object keys.",
    authority: AUTHORITY,
    limits: "Evaluated on JSON values of depth up to 3.",
  },
  histories: {
    arbitrary: jsonValue({ maxDepth: 3 }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => stringsSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT, stringsIn(plan));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "stringsIn collects strings", observedResult(observations), expected) ?? pass,
});
