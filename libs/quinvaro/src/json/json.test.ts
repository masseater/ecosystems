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

/** @hime5 quinvaro.test.json.helper-authority */
const HELPER_AUTHORITY = "libs/quinvaro/skills/reuse-portable-helpers/SKILL.md";

/** @hime5 quinvaro.test.json.non-json-token */
type NonJsonToken = "undefined" | "bigint" | "symbol" | "circular";

/** @hime5 quinvaro.test.json.non-json-tokens */
const NON_JSON_TOKENS: readonly NonJsonToken[] = ["undefined", "bigint", "symbol", "circular"];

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

const circularValue = (): Record<string, unknown> => {
  const value: Record<string, unknown> = {};
  value["self"] = value;
  return value;
};

const nonJsonValueOf = (token: NonJsonToken): unknown => {
  if (token === "undefined") {
    return Option.getOrUndefined(Option.none<unknown>());
  }
  if (token === "bigint") {
    return BigInt(Number("1"));
  }
  if (token === "symbol") {
    return Symbol("x");
  }
  return circularValue();
};

oracleProperty({
  id: "quinvaro.to-json-non-json",
  owns: ["src/json/json.ts#toJson"],
  law: {
    statement:
      "toJson returns String(value) for a value that JSON cannot hold, such as undefined, a bigint, a symbol or an object that refers to itself.",
    authority: HELPER_AUTHORITY,
    limits: "Evaluated on undefined, 1n, Symbol('x') and a self-referencing object.",
  },
  histories: { enumerated: NON_JSON_TOKENS },
  resolve: nonJsonValueOf,
  label: (token) => token,
  model: String,
  driver: (value, observe) => {
    observe(RESULT_CHECKPOINT, toJson(value));
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "toJson falls back to String",
      observedResult(observations),
      expected,
    ) ?? pass,
});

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
