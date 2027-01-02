import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";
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

/** @hime5 quinvaro.test.match.helper-authority */
const HELPER_AUTHORITY = "libs/quinvaro/skills/reuse-portable-helpers/SKILL.md";

/** @hime5 quinvaro.test.match.start */
const START = 0;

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

/** @hime5 quinvaro.test.match.last-index */
const LAST_INDEX = 2;

const groupsOfText = (pattern: RegExp, text: string): string =>
  Option.match(groupsOf(pattern)(text), {
    onNone: () => "none",
    onSome: (groups) =>
      pipe(
        Rec.toEntries({ ...groups }),
        Arr.map(([name, value]) => `${name}=${String(value)}`),
        Arr.join(","),
      ),
  });

/** @hime5 quinvaro.test.match.flag-plan */
interface FlagPlan {
  readonly global: boolean;
  readonly sticky: boolean;
  readonly text: string;
  readonly lastIndex: number;
}

/** @hime5 quinvaro.test.match.flag-reading */
interface FlagReading {
  readonly first: string;
  readonly second: string;
  readonly lastIndex: number;
}

const matchesOf = (plan: FlagPlan): boolean => {
  if (plan.sticky) {
    return Str.startsWith("x")(plan.text);
  }
  return Str.includes("x")(plan.text);
};

const groupsTextOf = (matches: boolean): string => {
  if (matches) {
    return "a=x";
  }
  return "none";
};

const flagTextOf = (present: boolean, flag: string): string => {
  if (present) {
    return flag;
  }
  return "";
};

const flagsSpec = (plan: FlagPlan): FlagReading => {
  const groups = groupsTextOf(matchesOf(plan));
  return { first: groups, second: groups, lastIndex: plan.lastIndex };
};

const flagsPatternOf = (plan: FlagPlan): RegExp =>
  new RegExp("(?<a>x)", `${flagTextOf(plan.global, "g")}${flagTextOf(plan.sticky, "y")}u`);

oracleProperty({
  id: "quinvaro.regular-expression-groups-flags",
  owns: ["src/match/match.ts#groupsOf"],
  law: {
    statement:
      "groupsOf matches a pattern with the g or y flag as if from the start of the text on every call and leaves the pattern's lastIndex unchanged, so a sticky pattern matches only when the text starts with the pattern.",
    authority: HELPER_AUTHORITY,
    limits:
      "Evaluated on fixed expressions with a named group that matches x, with and without the g and y flags, on x and ax with lastIndex 0 or 2.",
  },
  histories: {
    enumerated: [
      { global: true, sticky: false, text: "x", lastIndex: LAST_INDEX },
      { global: true, sticky: false, text: "ax", lastIndex: LAST_INDEX },
      { global: false, sticky: true, text: "x", lastIndex: LAST_INDEX },
      { global: false, sticky: true, text: "ax", lastIndex: LAST_INDEX },
      { global: true, sticky: true, text: "x", lastIndex: START },
      { global: false, sticky: false, text: "ax", lastIndex: START },
    ],
  },
  model: (plan) => flagsSpec(plan),
  driver: (plan, observe) => {
    const pattern = flagsPatternOf(plan);
    pattern.lastIndex = plan.lastIndex;
    observe(RESULT_CHECKPOINT, {
      first: groupsOfText(pattern, plan.text),
      second: groupsOfText(pattern, plan.text),
      lastIndex: pattern.lastIndex,
    });
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "groupsOf keeps the expression fresh",
      observedResult(observations),
      expected,
    ) ?? pass,
});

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
