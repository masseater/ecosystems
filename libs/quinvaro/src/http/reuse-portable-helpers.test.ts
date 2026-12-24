import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Option, String as Str } from "effect";
import { constantFrom, oneof } from "fast-check";

import { bearerToken } from "./http.ts";

/** @hime5 quinvaro.test.http-skill-task.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.http-skill-task.zero */
const ZERO = 0;

/** @hime5 quinvaro.test.http-skill-task.one */
const ONE = 1;

/** @hime5 quinvaro.test.http-skill-task.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 quinvaro.test.http-skill-task.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.http-skill-task.result */
const RESULT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT };
};

/** @hime5 quinvaro.test.http-skill-task.headers */
const HEADERS: readonly string[] = [
  "Bearer abc",
  "Basic abc",
  "bearer abc",
  "Bearerabc",
  "Token abc",
];

/** @hime5 quinvaro.test.http-skill-task.url */
const URL_TEXT = "https://worker.test/";

/** @hime5 quinvaro.test.http-skill-task.bearer */
const BEARER = "Bearer ";

const tokenSpec = (header: string | false): readonly string[] => {
  if (
    header !== false &&
    Str.toLowerCase(Str.slice(ZERO, BEARER.length)(header)) === Str.toLowerCase(BEARER)
  ) {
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

/** @hime5 quinvaro.test.http-skill-task.verdicts */
interface Verdicts {
  readonly correct: boolean;
  readonly mistakeCaught: boolean;
}

oracleProperty({
  id: "quinvaro.skill-task.reuse-portable-helpers",
  owns: ["src/http/http.ts#bearerToken"],
  law: {
    statement:
      "The expected solution of the reuse-portable-helpers task returns the token after Bearer in any case and a space and nothing for any other scheme or a missing header, and the replace solution returns a token for another scheme.",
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
