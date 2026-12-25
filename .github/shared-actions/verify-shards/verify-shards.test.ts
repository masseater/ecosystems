import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import {
  array,
  constant,
  constantFrom,
  dictionary,
  integer,
  oneof,
  record,
  shuffledSubarray,
} from "fast-check";
import type { Arbitrary } from "fast-check";
import { describe, expect, test } from "vite-plus/test";

import { problemsOf, reportFrom, sharedMark } from "./verify-shards.ts";
import type { Report } from "./verify-shards.ts";

/** @hime5 ecosystems.test.verify-shards.runs */
const RUNS = 100;

/** @hime5 ecosystems.test.verify-shards.zero */
const ZERO = 0;

/** @hime5 ecosystems.test.verify-shards.one */
const ONE = 1;

/** @hime5 ecosystems.test.verify-shards.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 ecosystems.test.verify-shards.max-shards */
const MAX_SHARDS = 8;

/** @hime5 ecosystems.test.verify-shards.min-shard-index */
const MIN_SHARD_INDEX = -2;

/** @hime5 ecosystems.test.verify-shards.min-shard-count */
const MIN_SHARD_COUNT = -1;

/** @hime5 ecosystems.test.verify-shards.max-duration */
const MAX_DURATION = 100;

/** @hime5 ecosystems.test.verify-shards.authority */
const AUTHORITY =
  ".github/shared-actions/verify-shards/action.yml and masseater/masseater.dev#2281 Section 4";

/** @hime5 ecosystems.test.verify-shards.results */
const JOB_RESULTS: readonly string[] = ["success", "failure", "cancelled", "skipped"];

/** @hime5 ecosystems.test.verify-shards.assignments */
const ASSIGNMENTS: readonly string[] = ["hash-a", "hash-b", "hash-c"];

/** @hime5 ecosystems.test.verify-shards.scenario */
interface Scenario {
  readonly result: string;
  readonly reports: readonly Report[];
}

/** @hime5 ecosystems.test.verify-shards.mutation-spec */
interface MutationSpec {
  readonly mutation: string;
  readonly targetIndex: number;
  readonly badResult: string;
}

const makeReport = (shard: number, shards: number, assignment: string): Report => ({
  shard,
  shards,
  assignment,
  durations: {},
});

const replaceReportAt = (
  reports: readonly Report[],
  targetIndex: number,
  transform: (entry: Report) => Report,
): readonly Report[] =>
  reports.map((entry, index) => {
    if (index === targetIndex) {
      return transform(entry);
    }
    return entry;
  });

const duplicateShardReport = (
  reports: readonly Report[],
  targetIndex: number,
): readonly Report[] => {
  const replacement = reports[(targetIndex + ONE) % reports.length];
  if (replacement === undefined) {
    return reports;
  }
  return replaceReportAt(reports, targetIndex, (entry) =>
    makeReport(replacement.shard, entry.shards, entry.assignment),
  );
};

const mutateSingleEntry = (entry: Report, mutation: string): Report => {
  if (mutation === "out-of-range-high") {
    return makeReport(entry.shards, entry.shards, entry.assignment);
  }
  if (mutation === "out-of-range-negative") {
    return makeReport(-ONE, entry.shards, entry.assignment);
  }
  if (mutation === "mismatch-assignment") {
    return makeReport(entry.shard, entry.shards, `${entry.assignment}-diff`);
  }
  return makeReport(entry.shard, entry.shards + ONE, entry.assignment);
};

const mutateReportEntry = (
  reports: readonly Report[],
  targetIndex: number,
  mutation: string,
): readonly Report[] => {
  if (mutation === "duplicate-one") {
    return duplicateShardReport(reports, targetIndex);
  }
  return replaceReportAt(reports, targetIndex, (entry) => mutateSingleEntry(entry, mutation));
};

const applyMutation = (
  base: Scenario,
  { mutation, targetIndex, badResult }: MutationSpec,
): Scenario => {
  if (base.reports[targetIndex] === undefined || mutation === "none") {
    return base;
  }
  if (mutation === "non-success-result") {
    return { result: badResult, reports: base.reports };
  }
  if (mutation === "empty-reports") {
    return { result: "success", reports: [] };
  }
  if (mutation === "drop-one") {
    return {
      result: "success",
      reports: base.reports.filter((_entry, index) => index !== targetIndex),
    };
  }
  return {
    result: "success",
    reports: mutateReportEntry(base.reports, targetIndex, mutation),
  };
};

/** @hime5 ecosystems.test.verify-shards.valid-scenario-arb */
const validScenarioArb: Arbitrary<Scenario> = record({
  count: integer({ min: ONE, max: MAX_SHARDS }),
  assignment: constantFrom(...ASSIGNMENTS),
}).chain(({ count, assignment }) =>
  shuffledSubarray(
    Array.from({ length: count }, (_slot, index) => makeReport(index, count, assignment)),
    { minLength: count, maxLength: count },
  ).map((reports) => ({ result: "success", reports })),
);

/** @hime5 ecosystems.test.verify-shards.mutation-kind-arb */
const mutationKindArb = constantFrom(
  "none",
  "non-success-result",
  "drop-one",
  "duplicate-one",
  "out-of-range-high",
  "out-of-range-negative",
  "mismatch-assignment",
  "mismatch-shards-count",
  "empty-reports",
);

/** @hime5 ecosystems.test.verify-shards.mutated-scenario-arb */
const mutatedScenarioArb: Arbitrary<Scenario> = validScenarioArb.chain((base) =>
  record({
    mutation: mutationKindArb,
    targetIndex: integer({ min: ZERO, max: base.reports.length - ONE }),
    badResult: constantFrom("failure", "cancelled", "skipped"),
  }).map((spec) => applyMutation(base, spec)),
);

/** @hime5 ecosystems.test.verify-shards.arbitrary-report-arb */
const arbitraryReportArb = record({
  shard: integer({ min: MIN_SHARD_INDEX, max: MAX_SHARDS }),
  shards: integer({ min: MIN_SHARD_COUNT, max: MAX_SHARDS }),
  assignment: constantFrom(...ASSIGNMENTS),
  durations: constant({}),
});

/** @hime5 ecosystems.test.verify-shards.arbitrary-scenario-arb */
const arbitraryScenarioArb: Arbitrary<Scenario> = record({
  result: constantFrom(...JOB_RESULTS),
  reports: array(arbitraryReportArb, { minLength: ZERO, maxLength: MAX_SHARDS }),
});

const isValidReport = (report: Report, count: number, assignment: string): boolean =>
  report.shards === count &&
  report.assignment === assignment &&
  Number.isInteger(report.shard) &&
  report.shard >= ZERO &&
  report.shard < count;

const hasAllUniqueShards = (reports: readonly Report[], assignment: string): boolean => {
  const count = reports.length;
  const seen = new Set<number>();
  for (const report of reports) {
    if (!isValidReport(report, count, assignment) || seen.has(report.shard)) {
      return false;
    }
    seen.add(report.shard);
  }
  return seen.size === count;
};

const specShouldPass = (scenario: Scenario): boolean => {
  const [first] = scenario.reports;
  if (scenario.result !== "success" || first === undefined) {
    return false;
  }
  return hasAllUniqueShards(scenario.reports, first.assignment);
};

const observedAt = (observations: readonly Observation[], checkpoint: string): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === checkpoint) {
      return entry.value;
    }
  }
  return { missingCheckpoint: checkpoint };
};

const checkResult = (
  observations: readonly Observation[],
  law: string,
  expected: unknown,
): Verdict => differs("passed", law, observedAt(observations, "passed"), expected) ?? pass;

oracleProperty({
  id: "verify-shards.sound-and-complete-validation",
  owns: [".github/shared-actions/verify-shards/verify-shards.ts#problemsOf"],
  law: {
    statement:
      "problemsOf returns zero problems if and only if result is 'success', reports is non-empty, every report agrees on shards === reports.length and assignment, and the shard indices are a bijection onto 0..count-1.",
    authority: AUTHORITY,
    limits: "Evaluated on finite integer shard indices and counts.",
  },
  histories: {
    arbitrary: oneof(validScenarioArb, mutatedScenarioArb, arbitraryScenarioArb),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => specShouldPass(plan),
  driver: (plan, observe) => {
    const problems = problemsOf(plan);
    observe("passed", problems.length === ZERO);
  },
  check: (_plan, observations, expected) =>
    checkResult(
      observations,
      "verify-shards accepts iff all 0..count-1 shards pass with matching assignments",
      expected,
    ),
});

/** @hime5 ecosystems.test.verify-shards.duration-value-arb */
const durationValueArb = oneof(integer({ min: ZERO, max: MAX_DURATION }), constant("bad"));

/** @hime5 ecosystems.test.verify-shards.durations-dict-arb */
const durationsDictArb = dictionary(constantFrom("a#check", "b#test"), durationValueArb);

/** @hime5 ecosystems.test.verify-shards.valid-raw-report-arb */
const validRawReportArb = record({
  shard: integer({ min: ZERO, max: MAX_SHARDS }),
  shards: integer({ min: ONE, max: MAX_SHARDS }),
  assignment: constantFrom(...ASSIGNMENTS),
  durations: durationsDictArb,
});

/** @hime5 ecosystems.test.verify-shards.bad-raw-report-arb */
const badRawReportArb = record({
  shard: constant("0"),
  shards: integer({ min: ONE, max: MAX_SHARDS }),
  assignment: constantFrom(...ASSIGNMENTS),
});

/** @hime5 ecosystems.test.verify-shards.raw-report-arb */
const rawReportArb = oneof(
  validRawReportArb,
  badRawReportArb,
  constant("not-an-object"),
  constant([]),
);

const isPlainObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const parseDurations = (rawDurations: unknown): Readonly<Record<string, number>> => {
  const durations: Record<string, number> = {};
  if (isPlainObject(rawDurations)) {
    for (const [key, val] of Object.entries(rawDurations)) {
      if (typeof val === "number") {
        durations[key] = val;
      }
    }
  }
  return durations;
};

const specParseReport = (input: unknown): readonly Report[] => {
  if (!isPlainObject(input)) {
    return [];
  }
  const { shard, shards, assignment, durations } = input;
  if (typeof shard !== "number" || typeof shards !== "number" || typeof assignment !== "string") {
    return [];
  }
  return [{ shard, shards, assignment, durations: parseDurations(durations) }];
};

oracleProperty({
  id: "verify-shards.report-from-parsing",
  owns: [".github/shared-actions/verify-shards/verify-shards.ts#reportFrom"],
  law: {
    statement:
      "reportFrom returns a single Report iff the parsed JSON is a record with numeric shard, numeric shards, and string assignment, retaining only numeric duration entries.",
    authority: AUTHORITY,
    limits: "Assumes already-parsed JSON values without prototype pollution.",
  },
  histories: {
    arbitrary: record({ input: rawReportArb }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => specParseReport(plan.input),
  driver: (plan, observe) => {
    observe("parsed", reportFrom(plan.input));
  },
  check: (_plan, observations, expected) =>
    differs(
      "parsed",
      "reportFrom validates fields and filters numeric durations",
      observedAt(observations, "parsed"),
      expected,
    ) ?? pass,
});

/** @hime5 ecosystems.test.verify-shards.mark */
const MARK = "verify-judged-verify-shard";

/** @hime5 ecosystems.test.verify-shards.both */
const BOTH: readonly Report[] = [makeReport(ZERO, ONE + ONE, "a"), makeReport(ONE, ONE + ONE, "a")];

describe("the mark of the commit", () => {
  test("is left when every shard left it, also when a shard found something", () => {
    expect(problemsOf({ result: "failure", reports: BOTH })).toHaveLength(ONE);
    expect(sharedMark(BOTH, [MARK, MARK])).toBe(MARK);
  });

  test("is not left when a shard did not check its share to the end", () => {
    expect(sharedMark(BOTH, [MARK])).toBe("");
    expect(sharedMark(BOTH.slice(ONE), [MARK])).toBe("");
  });

  test("is not left when the shards split the tasks in different ways", () => {
    const [first = makeReport(ZERO, ONE, "a")] = BOTH;

    expect(sharedMark([first, makeReport(ONE, ONE + ONE, "b")], [MARK, MARK])).toBe("");
  });
});
