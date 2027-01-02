import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Option, pipe } from "effect";
import { boolean, record, stringMatching } from "fast-check";

import { groupOf, groupsOf } from "./match.ts";

/** @hime5 quinvaro.test.match.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.match.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.match.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.match.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md";

/** @hime5 quinvaro.test.match.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.match.assignment */
const ASSIGNMENT = /^(?<key>\w+)=(?<value>\w+)$/u;

/** @hime5 quinvaro.test.match.word */
const word = stringMatching(/^\w{1,8}$/u);

/** @hime5 quinvaro.test.match.plan */
interface Plan {
  readonly key: string;
  readonly value: string;
  readonly matches: boolean;
}

const textOf = ({ key, value, matches }: Plan): string => {
  if (matches) {
    return `${key}=${value}`;
  }
  return `${key} ${value}`;
};

const groupsSpec = ({ key, value, matches }: Plan): readonly (readonly string[])[] => {
  if (matches) {
    return [[key, value], [value], []];
  }
  return [[], [], []];
};

oracleProperty({
  id: "quinvaro.regular-expression-groups",
  owns: ["src/match/match.ts#groupsOf", "src/match/match.ts#groupOf"],
  law: {
    statement:
      "groupsOf gives every named group and groupOf the one with that name when the text matches, and both give nothing when it does not match or has no such group.",
    authority: AUTHORITY,
    limits: "Evaluated on two words of 1 to 8 characters, joined so that they match or do not.",
  },
  histories: {
    arbitrary: record({ key: word, value: word, matches: boolean() }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: groupsSpec,
  driver: (plan, observe) => {
    const text = textOf(plan);
    const match = ASSIGNMENT.exec(text);
    const groups = pipe(
      groupsOf(ASSIGNMENT)(text),
      Option.map(({ key = "", value = "" }) => [key, value]),
      Option.getOrElse(() => []),
    );
    observe(RESULT_CHECKPOINT, [
      groups,
      Option.toArray(groupOf("value")(match)),
      Option.toArray(groupOf("other")(match)),
    ]);
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "groups are read by name", observedResult(observations), expected) ??
    pass,
});
