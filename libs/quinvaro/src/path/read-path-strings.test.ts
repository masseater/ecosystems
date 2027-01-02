import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Option, String as Str } from "effect";
import { array, constantFrom, record } from "fast-check";

import { below, toPosix } from "./path.ts";

/** @hime5 quinvaro.test.path-skill-task.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.path-skill-task.start */
const START = 0;

/** @hime5 quinvaro.test.path-skill-task.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.path-skill-task.step */
const STEP = 1;

/** @hime5 quinvaro.test.path-skill-task.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.path-skill-task.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.path-skill-task.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.path-skill-task.names */
const NAMES: readonly string[] = ["libs", "msch", "msch-tools", "src", "a.ts"];

/** @hime5 quinvaro.test.path-skill-task.separators */
const SEPARATORS: readonly string[] = ["/", "\\"];

/** @hime5 quinvaro.test.path-skill-task.path-arb */
const pathArb = record({
  names: array(constantFrom(...NAMES), { minLength: 1, maxLength: 4 }),
  separator: constantFrom(...SEPARATORS),
});

/** @hime5 quinvaro.test.path-skill-task.path-plan */
interface PathPlan {
  readonly names: readonly string[];
  readonly separator: string;
}

const written = ({ names, separator }: PathPlan): string => Arr.join(names, separator);

const insideSpec = (root: PathPlan, file: PathPlan): boolean => {
  if (file.names.length < root.names.length) {
    return false;
  }
  for (let index = START; index < root.names.length; index += STEP) {
    if (root.names[index] !== file.names[index]) {
      return false;
    }
  }
  return true;
};

oracleProperty({
  id: "quinvaro.skill-task.read-path-strings",
  owns: ["src/path/path.ts#below", "src/path/path.ts#toPosix"],
  law: {
    statement:
      "The expected solution of the read-path-strings task tells exactly when a file is the root or below it, whatever separator either path uses, and the startsWith solution is wrong for a sibling whose name starts with the root's name.",
    authority: AUTHORITY,
    limits:
      "Evaluated on paths of up to 4 segments from a fixed list that includes msch and msch-tools, written with / or a backslash.",
  },
  histories: {
    arbitrary: record({ root: pathArb, file: pathArb }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => insideSpec(plan.root, plan.file),
  driver: (plan, observe) => {
    const root = toPosix(written(plan.root));
    const file = toPosix(written(plan.file));
    observe(RESULT_CHECKPOINT, Option.isSome(below(root)(file)) || root === file);
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "insideRoot follows segments",
      observedResult(observations),
      expected,
    ) ?? pass,
});

oracleProperty({
  id: "quinvaro.skill-task.read-path-strings-mistake",
  owns: ["src/path/path.ts#below", "src/path/path.ts#toPosix"],
  law: {
    statement:
      "The startsWith solution of the read-path-strings task counts a sibling directory whose name starts with the root's name as inside the root.",
    authority: AUTHORITY,
    limits: "Evaluated on libs/msch against files in libs/msch-tools.",
  },
  histories: {
    arbitrary: constantFrom("libs/msch-tools/a.ts", "libs/msch-tools"),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: () => true,
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, Str.startsWith(toPosix("libs/msch"))(toPosix(plan)));
  },
  check: (_plan, observations, expected) =>
    differs(
      RESULT_CHECKPOINT,
      "startsWith confuses siblings",
      observedResult(observations),
      expected,
    ) ?? pass,
});
