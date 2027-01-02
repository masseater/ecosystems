import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Cause } from "effect";
import { constantFrom, oneof, record, string } from "fast-check";

import { reasonOf } from "./cause.ts";

/** @hime5 quinvaro.test.cause.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.cause.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.cause.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.cause.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.cause.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.cause.failure */
interface Failure {
  readonly kind: "string" | "error" | "message" | "text" | "number" | "cause";
  readonly text: string;
}

/** @hime5 quinvaro.test.cause.failure-arb */
const failureArb = record({
  kind: constantFrom("string", "error", "message", "text", "number", "cause"),
  text: oneof(string({ maxLength: 8 }), constantFrom("disk full")),
});

/** @hime5 quinvaro.test.cause.makers */
const MAKERS: Readonly<Record<Failure["kind"], (text: string) => unknown>> = {
  string: (text) => text,
  error: (text) => new Error(text),
  message: (text) => ({ _tag: "Failed", message: text }),
  text: (text) => ({ text }),
  number: (text) => text.length,
  cause: (text) => Cause.fail(new Error(text)),
};

const failureOf = ({ kind, text }: Failure): unknown => MAKERS[kind](text);

const reasonSpec = ({ kind, text }: Failure): string => {
  if (kind === "number") {
    return `${text.length}`;
  }
  return text;
};

oracleProperty({
  id: "quinvaro.reason-of",
  owns: ["src/cause/cause.ts#reasonOf"],
  law: {
    statement:
      "reasonOf reads a string as itself, the message of an error or of an object with a string message, the text of an object with a string text, the reason of the first error of a Cause, and anything else as String(value).",
    authority: AUTHORITY,
    limits: "Evaluated on short strings wrapped as each kind of failure and on numbers.",
  },
  histories: {
    arbitrary: failureArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => reasonSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, reasonOf(failureOf(plan)));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "reasonOf reads failures", observedResult(observations), expected) ??
    pass,
});
