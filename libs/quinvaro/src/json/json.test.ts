import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Option, Predicate, Record as Rec, Schema, pipe } from "effect";
import { json, jsonValue } from "fast-check";

import { stringsIn, toJson } from "./json.ts";

/** @hime5 quinvaro.test.json.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.json.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 quinvaro.test.json.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.json.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.json.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.json.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

const decoded = (text: string): readonly unknown[] => Option.toArray(decodeJson(text));

const stringsSpec = (value: unknown): readonly string[] => {
  const found: string[] = [];
  const pending: unknown[] = [value];
  while (pending.length > EMPTY_LENGTH) {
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
    observe(RESULT_CHECKPOINT, stringsIn(plan));
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "stringsIn collects strings",
      observedResult(observations),
      expected,
    ) ?? pass,
});

oracleProperty({
  id: "quinvaro.to-json",
  owns: ["src/json/json.ts#toJson"],
  law: {
    statement: "toJson writes a JSON value as a text that decodes to that value.",
    authority: AUTHORITY,
    limits: "Evaluated on JSON values of depth up to 3.",
  },
  histories: { arbitrary: json({ maxDepth: 3 }), runs: RUNS, fixedSeeds: FIXED_SEEDS },
  model: (plan) => decoded(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, pipe(decoded(plan), Arr.map(toJson), Arr.flatMap(decoded)));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "toJson writes JSON", observedResult(observations), expected) ??
    pass,
});
