import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Option, String as Str } from "effect";
import { array, constantFrom, oneof, record } from "fast-check";

import { bearerToken } from "#/http/index.ts";
import { below, toPosix } from "#/path/index.ts";

/** @hime5 quinvaro.test.skill-tasks.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.skill-tasks.zero */
const ZERO = 0;

/** @hime5 quinvaro.test.skill-tasks.one */
const ONE = 1;

/** @hime5 quinvaro.test.skill-tasks.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 quinvaro.test.skill-tasks.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.skill-tasks.result */
const RESULT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT };
};

/** @hime5 quinvaro.test.skill-tasks.names */
const NAMES: readonly string[] = ["libs", "msch", "msch-tools", "src", "a.ts"];

/** @hime5 quinvaro.test.skill-tasks.separators */
const SEPARATORS: readonly string[] = ["/", "\\"];

/** @hime5 quinvaro.test.skill-tasks.headers */
const HEADERS: readonly string[] = [
  "Bearer abc",
  "Basic abc",
  "bearer abc",
  "Bearerabc",
  "Token abc",
];

/** @hime5 quinvaro.test.skill-tasks.url */
const URL_TEXT = "https://worker.test/";

/** @hime5 quinvaro.test.skill-tasks.bearer */
const BEARER = "Bearer ";

/** @hime5 quinvaro.test.skill-tasks.path-arb */
const pathArb = record({
  names: array(constantFrom(...NAMES), { minLength: 1, maxLength: 4 }),
  separator: constantFrom(...SEPARATORS),
});

/** @hime5 quinvaro.test.skill-tasks.path-plan */
interface PathPlan {
  readonly names: readonly string[];
  readonly separator: string;
}

const written = ({ names, separator }: PathPlan): string => Arr.join(names, separator);

const insideSpec = (root: PathPlan, file: PathPlan): boolean => {
  if (file.names.length < root.names.length) {
    return false;
  }
  for (let index = ZERO; index < root.names.length; index += ONE) {
    if (root.names[index] !== file.names[index]) {
      return false;
    }
  }
  return true;
};

const tokenSpec = (header: string | false): readonly string[] => {
  if (header !== false && Str.startsWith(BEARER)(header)) {
    return [Str.slice(BEARER.length)(header)];
  }
  return [];
};

const requestWith = (header: string | false): Request => {
  if (header === false) {
    return new Request(URL_TEXT);
  }
  return new Request(URL_TEXT, { headers: { authorization: header } });
};

/** @hime5 quinvaro.test.skill-tasks.verdicts */
interface Verdicts {
  readonly correct: boolean;
  readonly mistakeCaught: boolean;
}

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
    observe(RESULT, Option.isSome(below(root)(file)) || root === file);
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "insideRoot follows segments", observedResult(observations), expected) ?? pass,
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
    observe(RESULT, Str.startsWith(toPosix("libs/msch"))(toPosix(plan)));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "startsWith confuses siblings", observedResult(observations), expected) ?? pass,
});

oracleProperty({
  id: "quinvaro.skill-task.reuse-portable-helpers",
  owns: ["src/http/http.ts#bearerToken"],
  law: {
    statement:
      "The expected solution of the reuse-portable-helpers task returns the token after Bearer and a space and nothing for any other scheme or a missing header, and the replace solution returns a token for another scheme.",
    authority: AUTHORITY,
    limits: "Evaluated on a fixed list of authorization headers and a missing header.",
  },
  histories: {
    arbitrary: oneof(constantFrom(...HEADERS), constantFrom(false as const)),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan): Verdicts => ({ correct: true, mistakeCaught: plan === "Basic abc" }),
  driver: (plan, observe) => {
    const request = requestWith(plan);
    const expected = tokenSpec(plan);
    const correct = Option.toArray(bearerToken(request));
    const mistake = Option.fromNullishOr(request.headers.get("authorization")).pipe(
      Option.map(Str.replace(BEARER, "")),
      Option.toArray,
    );
    observe(RESULT, {
      correct:
        Arr.join(correct, "") === Arr.join(expected, "") && correct.length === expected.length,
      mistakeCaught: plan === "Basic abc" && mistake.length > ZERO && expected.length === ZERO,
    });
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "tokenOf reads only Bearer", observedResult(observations), expected) ?? pass,
});
