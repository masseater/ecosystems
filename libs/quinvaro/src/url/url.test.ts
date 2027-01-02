import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Option } from "effect";
import { constantFrom } from "fast-check";

import { hostOf } from "./url.ts";

/** @hime5 quinvaro.test.url.runs */
const RUNS = 100;

/** @hime5 quinvaro.test.url.fixed-seed */
const FIXED_SEED = 1;

/** @hime5 quinvaro.test.url.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [FIXED_SEED];

/** @hime5 quinvaro.test.url.authority */
const AUTHORITY = "libs/quinvaro/AGENTS.md and masseater/masseater.dev#2417";

/** @hime5 quinvaro.test.url.result-checkpoint */
const RESULT_CHECKPOINT = "result";

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT_CHECKPOINT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT_CHECKPOINT };
};

/** @hime5 quinvaro.test.url.samples */
const SAMPLES: readonly string[] = [
  "https://example.com/path",
  "https://example.com:8443/",
  "http://user:pass@sub.example.org/a?b#c",
  "file:///tmp/x",
  "mailto:someone",
  "example.com",
  "",
  "https://",
  "http://[::1]:8080/",
];

/** @hime5 quinvaro.test.url.hosts */
const HOSTS: ReadonlyMap<string, string> = new Map([
  ["https://example.com/path", "example.com"],
  ["https://example.com:8443/", "example.com:8443"],
  ["http://user:pass@sub.example.org/a?b#c", "sub.example.org"],
  ["file:///tmp/x", ""],
  ["mailto:someone", ""],
  ["http://[::1]:8080/", "[::1]:8080"],
]);

const hostSpec = (url: string): readonly string[] => {
  const host = HOSTS.get(url);
  if (typeof host === "string") {
    return [host];
  }
  return [];
};

oracleProperty({
  id: "quinvaro.host-of",
  owns: ["src/url/url.ts#hostOf"],
  law: {
    statement:
      "hostOf gives the host and port of a URL that parses and nothing for text that is not a URL.",
    authority: AUTHORITY,
    limits:
      "Evaluated on a fixed list of absolute URLs, URLs without a host and text that does not parse.",
  },
  histories: {
    arbitrary: constantFrom(...SAMPLES),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => hostSpec(plan),
  driver: (plan, observe) => {
    observe(RESULT_CHECKPOINT, Option.toArray(hostOf(plan)));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT_CHECKPOINT, "hostOf reads the host", observedResult(observations), expected) ??
    pass,
});
