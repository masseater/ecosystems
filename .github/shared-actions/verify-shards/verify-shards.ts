import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { EXIT_FAILURE, appendTo, env, isRecord, stringField } from "#shared/runner.ts";

/** @hime5 ecosystems.verify-shards.agreed-count */
const AGREED_COUNT = 1;

/** @hime5 ecosystems.verify-shards.seconds-field */
const SECONDS_FIELD = 1;

/** @hime5 ecosystems.verify-shards.no-shards */
const NO_SHARDS = 0;

/** @hime5 ecosystems.verify-shards.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 ecosystems.verify-shards.no-mark */
const NO_MARK = "";

/** @hime5 ecosystems.verify-shards.report */
export interface Report {
  readonly shard: number;
  readonly shards: number;
  readonly assignment: string;
  readonly durations: Readonly<Record<string, number>>;
}

/** @hime5 ecosystems.verify-shards.verification */
export interface Verification {
  readonly result: string;
  readonly reports: readonly Report[];
}

const numbers = (value: unknown): Readonly<Record<string, number>> => {
  if (!isRecord(value)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, number] => typeof entry[SECONDS_FIELD] === "number",
    ),
  );
};

const isShard = (shard: unknown, shards: unknown, assignment: unknown): boolean =>
  typeof shard === "number" && typeof shards === "number" && typeof assignment === "string";

export const reportFrom = (parsed: unknown): readonly Report[] => {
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

const sentIn = (directory: string, name: string): readonly unknown[] => {
  if (!existsSync(directory)) {
    return [];
  }
  const folders = readdirSync(directory).map((shard) => path.join(directory, shard));
  return [directory, ...folders]
    .map((folder) => path.join(folder, name))
    .filter((file) => existsSync(file))
    .map((file): unknown => JSON.parse(readFileSync(file, "utf8")));
};

const resultProblems = (result: string): readonly string[] => {
  if (result === "success") {
    return [];
  }
  return [`the shard jobs ended with ${result}`];
};

const countProblems = (reports: readonly Report[]): readonly string[] => {
  const counts = new Set(reports.map((report) => report.shards));
  const [count = NO_SHARDS] = counts;
  if (reports.length > EMPTY_LENGTH && counts.size === AGREED_COUNT && reports.length === count) {
    return [];
  }
  return [`${String(reports.length)} reports came from shards of counts ${[...counts].join(", ")}`];
};

const missingProblems = (reports: readonly Report[]): readonly string[] => {
  const [count = NO_SHARDS] = reports.map((report) => report.shards);
  if (!Number.isInteger(count) || count <= NO_SHARDS) {
    return [];
  }
  const seen = new Set(reports.map((report) => report.shard));
  const missing = Array.from({ length: count }, (_slot, index) => index).filter(
    (index) => !seen.has(index),
  );
  if (missing.length === EMPTY_LENGTH) {
    return [];
  }
  return [`no report from shards ${missing.join(", ")}`];
};

const assignmentProblems = (reports: readonly Report[]): readonly string[] => {
  if (new Set(reports.map((report) => report.assignment)).size <= AGREED_COUNT) {
    return [];
  }
  return ["the shards split the tasks in different ways"];
};

export const problemsOf = ({ result, reports }: Verification): readonly string[] => [
  ...resultProblems(result),
  ...countProblems(reports),
  ...missingProblems(reports),
  ...assignmentProblems(reports),
];

const isWhole = (reports: readonly Report[]): boolean =>
  problemsOf({ result: "success", reports }).length === EMPTY_LENGTH;

export const sharedMark = (reports: readonly Report[], marks: readonly string[]): string => {
  const [mark = NO_MARK, ...others] = new Set(marks);
  if (!isWhole(reports) || marks.length !== reports.length || others.length > EMPTY_LENGTH) {
    return NO_MARK;
  }
  return mark;
};

if (import.meta.main) {
  const directory = env("VERIFY_REPORTS");
  const reports = sentIn(directory, "report.json").flatMap((sent) => reportFrom(sent));
  const marks = sentIn(directory, "mark.json").map((sent) => stringField(sent, "mark"));
  const target = env("VERIFY_DURATIONS");
  const merged = Object.fromEntries(reports.flatMap((report) => Object.entries(report.durations)));
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify(merged));
  appendTo("GITHUB_OUTPUT", { mark: sharedMark(reports, marks), whole: String(isWhole(reports)) });

  const problems = problemsOf({ result: env("VERIFY_RESULT"), reports });
  for (const problem of problems) {
    console.error(`verify failed: ${problem}`);
  }
  if (problems.length > EMPTY_LENGTH) {
    process.exitCode = EXIT_FAILURE;
  }
}
