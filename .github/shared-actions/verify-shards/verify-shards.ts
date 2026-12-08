import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { EXIT_FAILURE, env, isRecord } from "../shared/runner.ts";

/** @hime5 ecosystems.verify-shards.single At most one distinct value, used to require that every shard reports the same shard count and the same task split. */
const SINGLE = 1;

/** @hime5 ecosystems.verify-shards.entry-value-index Position of the value inside an object entry pair, used to keep only numeric durations. */
const VALUE = 1;

/** @hime5 ecosystems.verify-shards.none Zero, the count of reports or problems that means nothing was found. */
const NONE = 0;

interface Report {
  readonly shard: number;
  readonly shards: number;
  readonly assignment: string;
  readonly durations: Readonly<Record<string, number>>;
}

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

const isShard = (shard: unknown, shards: unknown, assignment: unknown): boolean =>
  typeof shard === "number" && typeof shards === "number" && typeof assignment === "string";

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

const reportOf = (file: string): readonly Report[] => {
  if (!existsSync(file)) {
    return [];
  }
  return reportFrom(JSON.parse(readFileSync(file, "utf8")));
};

const reportsIn = (directory: string): readonly Report[] => {
  if (!existsSync(directory)) {
    return [];
  }
  return readdirSync(directory).flatMap((name) =>
    reportOf(path.join(directory, name, "report.json")),
  );
};

const resultProblems = (result: string): readonly string[] => {
  if (result === "success") {
    return [];
  }
  return [`the shard jobs ended with ${result}`];
};

const countProblems = (reports: readonly Report[]): readonly string[] => {
  const counts = new Set(reports.map((report) => report.shards));
  const [count = NONE] = counts;
  if (reports.length > NONE && counts.size === SINGLE && reports.length === count) {
    return [];
  }
  return [`${String(reports.length)} reports came from shards of counts ${[...counts].join(", ")}`];
};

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

const assignmentProblems = (reports: readonly Report[]): readonly string[] => {
  if (new Set(reports.map((report) => report.assignment)).size <= SINGLE) {
    return [];
  }
  return ["the shards split the tasks in different ways"];
};

/** @hime5 ecosystems.verify-shards.reports Every shard report downloaded for this verify run. */
const reports = reportsIn(env("VERIFY_REPORTS"));

/** @hime5 ecosystems.verify-shards.durations-target Path the merged task durations are written to, so the next run can balance its shards. */
const target = env("VERIFY_DURATIONS");

/** @hime5 ecosystems.verify-shards.merged-durations Task durations from all shards combined into one record. */
const merged = Object.fromEntries(reports.flatMap((report) => Object.entries(report.durations)));
mkdirSync(path.dirname(target), { recursive: true });
writeFileSync(target, JSON.stringify(merged));

/** @hime5 ecosystems.verify-shards.problems Every reason the sharded verify run failed, printed before the job exits with failure. */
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
