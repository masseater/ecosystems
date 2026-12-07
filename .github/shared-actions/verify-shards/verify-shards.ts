import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { EXIT_FAILURE, env, isRecord } from "../shared/runner.ts";

/**
 * At most one distinct value, used to require that every shard reports the same shard count and the
 * same task split.
 * @hime5 ecosystems.verify-shards.single
 */
const SINGLE = 1;

/**
 * Position of the value inside an object entry pair, used to keep only numeric durations.
 * @hime5 ecosystems.verify-shards.entry-value-index
 */
const VALUE = 1;

/**
 * Zero, the count of reports or problems that means nothing was found.
 * @hime5 ecosystems.verify-shards.none
 */
const NONE = 0;

/**
 * What one verify shard job recorded: its index, how many shards ran, how the tasks were assigned
 * and how long each task took.
 */
interface Report {
  readonly shard: number;
  readonly shards: number;
  readonly assignment: string;
  readonly durations: Readonly<Record<string, number>>;
}

/**
 * Keeps only the entries of a parsed object whose values are numbers, dropping anything malformed
 * in a shard's durations.
 */
const numbers = (value: unknown): Readonly<Record<string, number>> => {
  if (!isRecord(value)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, number] => typeof entry[VALUE] === "number",
    ),
  );
};

/**
 * Tells whether parsed fields carry a shard index, a shard count and an assignment of the right
 * kinds.
 */
const isShard = (shard: unknown, shards: unknown, assignment: unknown): boolean =>
  typeof shard === "number" && typeof shards === "number" && typeof assignment === "string";

/** Turns parsed JSON into a shard report, or nothing when it lacks the expected fields. */
const reportFrom = (parsed: unknown): readonly Report[] => {
  if (!isRecord(parsed)) {
    return [];
  }
  const { shard, shards, assignment, durations } = parsed;
  if (!isShard(shard, shards, assignment)) {
    return [];
  }
  return [
    {
      shard: Number(shard),
      shards: Number(shards),
      assignment: String(assignment),
      durations: numbers(durations),
    },
  ];
};

/** Reads the report a shard job left in a file, or nothing when the file is absent. */
const reportOf = (file: string): readonly Report[] => {
  if (!existsSync(file)) {
    return [];
  }
  return reportFrom(JSON.parse(readFileSync(file, "utf8")));
};

/** Collects the reports of every shard artifact downloaded under a directory. */
const reportsIn = (directory: string): readonly Report[] => {
  if (!existsSync(directory)) {
    return [];
  }
  return readdirSync(directory).flatMap((name) =>
    reportOf(path.join(directory, name, "report.json")),
  );
};

/** Reports a failure when the shard jobs did not all end successfully. */
const resultProblems = (result: string): readonly string[] => {
  if (result === "success") {
    return [];
  }
  return [`the shard jobs ended with ${result}`];
};

/**
 * Reports a failure unless exactly as many reports arrived as the shards they all claim to be part
 * of.
 */
const countProblems = (reports: readonly Report[]): readonly string[] => {
  const counts = new Set(reports.map((report) => report.shards));
  const [count = NONE] = counts;
  if (reports.length > NONE && counts.size === SINGLE && reports.length === count) {
    return [];
  }
  return [`${String(reports.length)} reports came from shards of counts ${[...counts].join(", ")}`];
};

/** Lists the shard indexes that left no report behind. */
const missingProblems = (reports: readonly Report[]): readonly string[] => {
  const [count = NONE] = reports.map((report) => report.shards);
  const seen = new Set(reports.map((report) => report.shard));
  const missing = Array.from({ length: count }, (_slot, index) => index).filter(
    (index) => !seen.has(index),
  );
  if (missing.length === NONE) {
    return [];
  }
  return [`no report from shards ${missing.join(", ")}`];
};

/** Reports a failure when shards disagree on how the tasks were split among them. */
const assignmentProblems = (reports: readonly Report[]): readonly string[] => {
  if (new Set(reports.map((report) => report.assignment)).size <= SINGLE) {
    return [];
  }
  return ["the shards split the tasks in different ways"];
};

/**
 * Every shard report downloaded for this verify run.
 * @hime5 ecosystems.verify-shards.reports
 */
const reports = reportsIn(env("VERIFY_REPORTS"));

/**
 * Path the merged task durations are written to, so the next run can balance its shards.
 * @hime5 ecosystems.verify-shards.durations-target
 */
const target = env("VERIFY_DURATIONS");

/**
 * Task durations from all shards combined into one record.
 * @hime5 ecosystems.verify-shards.merged-durations
 */
const merged = Object.fromEntries(reports.flatMap((report) => Object.entries(report.durations)));
mkdirSync(path.dirname(target), { recursive: true });
writeFileSync(target, JSON.stringify(merged));

/**
 * Every reason the sharded verify run failed, printed before the job exits with failure.
 * @hime5 ecosystems.verify-shards.problems
 */
const problems = [
  ...resultProblems(env("VERIFY_RESULT")),
  ...countProblems(reports),
  ...missingProblems(reports),
  ...assignmentProblems(reports),
];
for (const problem of problems) {
  console.error(`verify failed: ${problem}`);
}
if (problems.length > NONE) {
  process.exitCode = EXIT_FAILURE;
}
