import { expect, test } from "vite-plus/test";

import { spansOfLog } from "./ci-telemetry.ts";

/** @hime5 ecosystems.test.ci-telemetry.nanos-per-milli */
const NANOS_PER_MILLI = 1_000_000n;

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
