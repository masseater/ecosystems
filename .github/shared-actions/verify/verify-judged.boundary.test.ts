import { mkdtempDisposableSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vite-plus/test";

import { NO_MARK } from "./verify-base.ts";
import { markLeft } from "./verify-judged.ts";

/** @hime5 ecosystems.test.verify-judged.mark */
const MARK = "verify-judged-verify-verify";

/** @hime5 ecosystems.test.verify-judged.base-at */
const BASE_AT = 1000;

/** @hime5 ecosystems.test.verify-judged.earlier */
const EARLIER = 900;

/** @hime5 ecosystems.test.verify-judged.later */
const LATER = 1100;

/** @hime5 ecosystems.test.verify-judged.written */
interface Written {
  readonly file: string;
  readonly value: unknown;
  readonly at: number;
}

/** @hime5 ecosystems.test.verify-judged.base */
const BASE: Written = { file: "base", value: { mark: MARK }, at: BASE_AT };

const markAfter = (written: readonly Written[]): string => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "verify-judged-"));
  for (const { file, value, at } of written) {
    const target = path.join(directory.path, file);
    writeFileSync(target, JSON.stringify(value));
    utimesSync(target, at, at);
  }
  return markLeft({
    base: path.join(directory.path, "base"),
    ended: path.join(directory.path, "ended"),
    report: path.join(directory.path, "report"),
  });
};

test("a run that ended every task leaves the mark, whatever the tasks found", () => {
  expect(markAfter([BASE, { file: "ended", value: {}, at: LATER }])).toBe(MARK);
});

test("a run that broke before its tasks ended leaves none", () => {
  expect(markAfter([BASE])).toBe(NO_MARK);
});

test("the file of an earlier run that the cache restored does not count as the end of this one", () => {
  expect(markAfter([BASE, { file: "ended", value: {}, at: EARLIER }])).toBe(NO_MARK);
});

test("a run that left out the tasks behind a failed one leaves none", () => {
  const ended = { file: "ended", value: {}, at: LATER };
  const report = (notRun: readonly string[]): Written => ({
    file: "report",
    value: { shard: 0, shards: 4, notRun },
    at: LATER,
  });

  expect(markAfter([BASE, ended, report(["commitlint"])])).toBe(NO_MARK);
  expect(markAfter([BASE, ended, report([])])).toBe(MARK);
});

test("a run that could not read the marks of earlier runs leaves none", () => {
  const blind = { ...BASE, value: { mark: NO_MARK } };

  expect(markAfter([blind, { file: "ended", value: {}, at: LATER }])).toBe(NO_MARK);
});
