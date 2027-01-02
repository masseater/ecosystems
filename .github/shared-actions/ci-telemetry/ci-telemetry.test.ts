import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { expect, test } from "vite-plus/test";

import { field, stringField } from "#shared/runner.ts";

import { spansOfLog } from "./ci-telemetry.ts";

/** @hime5 ecosystems.test.ci-telemetry.nanos-per-milli */
const NANOS_PER_MILLI = 1_000_000n;

/** @hime5 ecosystems.test.ci-telemetry.exit-success */
const EXIT_SUCCESS = 0;

/** @hime5 ecosystems.test.ci-telemetry.status-unset */
const STATUS_UNSET = 0;

/** @hime5 ecosystems.test.ci-telemetry.status-error */
const STATUS_ERROR = 2;

/** @hime5 ecosystems.test.ci-telemetry.step-start */
const STEP_START = 0n;

/** @hime5 ecosystems.test.ci-telemetry.step-end */
const STEP_END = 99_999_999_999_999_999_999n;

/** @hime5 ecosystems.test.ci-telemetry.steps */
const steps = [{ name: "verify", conclusion: "success", start: STEP_START, end: STEP_END }];

const instant = (second: string): bigint =>
  BigInt(Date.parse(`2026-11-28T02:59:${second}Z`)) * NANOS_PER_MILLI;

const stamped = (second: string, body: string): string =>
  `2026-11-28T02:59:${second}.0000000Z ${body}`;

test("closes a vp task at the line that heads its output and keeps its cache status", () => {
  const log = [
    stamped("05", "[app#check] ~/app$ vp check ○ cache miss: no previous cache entry, executing"),
    stamped("35", "── [app#check] ──"),
  ].join("\n");

  expect(spansOfLog("job", steps, log)).toMatchObject([
    {
      name: "app#check",
      start: instant("05"),
      end: instant("35"),
      attributes: { "vp.task.cache": "cache miss" },
    },
  ]);
});

test("records a step inside a composite action", () => {
  const log = [
    stamped("01", "##[start-action display=Run%20setup;id=__self.__run]"),
    stamped(
      "21",
      "##[end-action id=__self.__run;outcome=success;conclusion=success;duration_ms=1]",
    ),
  ].join("\n");

  expect(spansOfLog("job", steps, log)).toMatchObject([
    { name: "Run setup", start: instant("01"), end: instant("21") },
  ]);
});

test("closes an action without an end line at the last time of the log", () => {
  const log = [
    stamped("01", "##[start-action display=Run%20setup;id=__self.__run]"),
    stamped("07", "ordinary line"),
  ].join("\n");

  expect(spansOfLog("job", steps, log)).toStrictEqual([
    {
      key: "job/action/0/__self.__run",
      parent: "job/step/0",
      name: "Run setup",
      start: instant("01"),
      end: instant("07"),
      attributes: { "github.action.id": "__self.__run" },
      failed: false,
    },
  ]);
});

test("closes a task without an end line at the last time of the log", () => {
  const log = [
    stamped("05", "[app#check] ~/app$ vp check ○ cache miss: no previous cache entry, executing"),
    stamped("09", "ordinary line"),
  ].join("\n");

  expect(spansOfLog("job", steps, log)).toStrictEqual([
    {
      key: "job/task/0/app#check",
      parent: "job/step/0",
      name: "app#check",
      start: instant("05"),
      end: instant("09"),
      attributes: {
        "vp.task.command": "vp check",
        "vp.task.cache": "cache miss",
        "vp.task.cache.reason": "no previous cache entry",
      },
      failed: false,
    },
  ]);
});

test("reads a cache status followed by the replaying progress", () => {
  const log = [
    stamped("05", "[app#check] ~/app$ vp check ◉ cache hit, replaying"),
    stamped("35", "── [app#check] ──"),
  ].join("\n");

  expect(spansOfLog("job", steps, log)).toMatchObject([
    {
      name: "app#check",
      attributes: { "vp.task.cache": "cache hit", "vp.task.cache.reason": "" },
    },
  ]);
});

test("reads a cache status with a reason and the executing progress after the skipped marker", () => {
  const log = [
    stamped("05", "[app#check] ~/app$ vp check ⊘ cache disabled: no cache, replaying"),
    stamped("35", "── [app#check] ──"),
  ].join("\n");

  expect(spansOfLog("job", steps, log)).toMatchObject([
    {
      name: "app#check",
      attributes: { "vp.task.cache": "cache disabled", "vp.task.cache.reason": "no cache" },
    },
  ]);
});

test("marks a timed out action failed and leaves a cancelled action unfailed", () => {
  const log = [
    stamped("01", "##[start-action display=Cancelled;id=c]"),
    stamped("02", "##[end-action id=c;outcome=skipped;conclusion=cancelled;duration_ms=1]"),
    stamped("03", "##[start-action display=Timed%20out;id=t]"),
    stamped("04", "##[end-action id=t;outcome=failure;conclusion=timed_out;duration_ms=1]"),
  ].join("\n");

  expect(spansOfLog("job", steps, log)).toStrictEqual([
    {
      key: "job/action/0/c",
      parent: "job/step/0",
      name: "Cancelled",
      start: instant("01"),
      end: instant("02"),
      attributes: { "github.action.id": "c", "github.action.conclusion": "cancelled" },
      failed: false,
    },
    {
      key: "job/action/1/t",
      parent: "job/step/0",
      name: "Timed out",
      start: instant("03"),
      end: instant("04"),
      attributes: { "github.action.id": "t", "github.action.conclusion": "timed_out" },
      failed: true,
    },
  ]);
});

test("reads a line after a byte order mark and ignores a malformed timestamp", () => {
  const log = [
    `\uFEFF${stamped("01", "##[start-action display=Run%20setup;id=__self.__run]")}`,
    "2026-11-28T02:59:10Z ##[end-action id=__self.__run;outcome=success;conclusion=failure;duration_ms=1]",
    stamped(
      "21",
      "##[end-action id=__self.__run;outcome=success;conclusion=success;duration_ms=1]",
    ),
  ].join("\n");

  expect(spansOfLog("job", steps, log)).toMatchObject([
    { name: "Run setup", start: instant("01"), end: instant("21"), failed: false },
  ]);
});

const arrayOf = (value: unknown, key: string): readonly unknown[] => {
  const found = field(value, key);
  if (!Array.isArray(found)) {
    throw new TypeError(`${key} is not an array`);
  }
  return found;
};

const spansInTrace = (text: string): readonly unknown[] => {
  const trace: unknown = JSON.parse(text);
  const [resourceSpan] = arrayOf(trace, "resourceSpans");
  const [scopeSpan] = arrayOf(resourceSpan, "scopeSpans");
  return arrayOf(scopeSpan, "spans");
};

const attributeEntriesOf = (span: unknown): readonly unknown[] => arrayOf(span, "attributes");

const hasAttribute = (span: unknown, key: string): boolean =>
  attributeEntriesOf(span).some((entry) => stringField(entry, "key") === key);

const stringAttributeOf = (span: unknown, key: string): unknown => {
  const found = attributeEntriesOf(span).find((entry) => stringField(entry, "key") === key);
  if (found === undefined) {
    throw new TypeError(`no attribute ${key}`);
  }
  return field(field(found, "value"), "stringValue");
};

const statusCodeIn = (span: unknown): unknown => field(field(span, "status"), "code");

const preloadSource = (): string =>
  [
    'import childProcess from "node:child_process";',
    'import { syncBuiltinESMExports } from "node:module";',
    "childProcess.execFileSync = (_command, args) => {",
    '  if (Array.isArray(args) && args.includes("--jq")) return process.env.FAKE_JOBS ?? "";',
    '  return "";',
    "};",
    "syncBuiltinESMExports();",
  ].join("\n");

const jobOf = (conclusion: string): unknown => ({
  id: "42",
  name: "verify",
  conclusion,
  created_at: "2026-11-28T02:00:00Z",
  started_at: "2026-11-28T02:00:10Z",
  completed_at: "2026-11-28T02:01:00Z",
  runner_name: "runner",
  workflow_name: "verify",
  head_sha: "abc",
  head_branch: "main",
  steps: [
    {
      name: "step",
      conclusion,
      started_at: "2026-11-28T02:00:10Z",
      completed_at: "2026-11-28T02:01:00Z",
    },
  ],
});

const traceOf = (conclusion: string): readonly unknown[] => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "ci-telemetry-"));
  const preload = path.join(directory.path, "preload.mjs");
  writeFileSync(preload, preloadSource());
  const files = path.join(directory.path, "files");
  const child = spawnSync(
    process.execPath,
    ["--import", pathToFileURL(preload).href, path.join(import.meta.dirname, "ci-telemetry.ts")],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        CI_TELEMETRY_FILES: files,
        FAKE_JOBS: `${JSON.stringify(jobOf(conclusion))}\n`,
        GH_TOKEN: "token",
        GITHUB_REPOSITORY: "owner/name",
        GITHUB_RUN_ATTEMPT: "1",
        GITHUB_RUN_ID: "1",
        GITHUB_SERVER_URL: "https://github.com",
      },
    },
  );
  if (child.status !== EXIT_SUCCESS) {
    throw new Error(child.stderr);
  }
  return spansInTrace(readFileSync(path.join(files, "ci.jsonl"), "utf8"));
};

const telemetryOf = (
  conclusion: string,
): {
  readonly rootResult: unknown;
  readonly rootStatus: unknown;
  readonly jobResult: unknown;
  readonly jobStatus: unknown;
  readonly stepStatus: unknown;
} => {
  const spans = traceOf(conclusion);
  const [root] = spans;
  const jobSpan = spans.find((span) => hasAttribute(span, "cicd.pipeline.task.run.result"));
  const stepSpan = spans.find((span) => hasAttribute(span, "github.step.conclusion"));
  if (jobSpan === undefined || stepSpan === undefined) {
    throw new TypeError("no job or step span");
  }
  return {
    rootResult: stringAttributeOf(root, "cicd.pipeline.result"),
    rootStatus: statusCodeIn(root),
    jobResult: stringAttributeOf(jobSpan, "cicd.pipeline.task.run.result"),
    jobStatus: statusCodeIn(jobSpan),
    stepStatus: statusCodeIn(stepSpan),
  };
};

test("records a cancelled run as cancellation without an error status", () => {
  expect(telemetryOf("cancelled")).toStrictEqual({
    rootResult: "cancellation",
    rootStatus: STATUS_UNSET,
    jobResult: "cancellation",
    jobStatus: STATUS_UNSET,
    stepStatus: STATUS_UNSET,
  });
});

test("records a timed out run as timeout with an error status", () => {
  expect(telemetryOf("timed_out")).toStrictEqual({
    rootResult: "timeout",
    rootStatus: STATUS_ERROR,
    jobResult: "timeout",
    jobStatus: STATUS_ERROR,
    stepStatus: STATUS_ERROR,
  });
});
