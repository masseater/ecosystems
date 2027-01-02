import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { appendTo, env, isRecord, stringField } from "#shared/runner.ts";

import { NO_MARK } from "./verify-base.ts";

/** @hime5 ecosystems.verify-judged.empty-length */
const EMPTY_LENGTH = 0;

/** @hime5 ecosystems.verify-judged.files */
export interface Files {
  readonly base: string;
  readonly ended: string;
  readonly report: string;
}

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, "utf8"));

const writtenAfter = (file: string, earlier: string): boolean =>
  existsSync(file) && statSync(file).mtimeMs > statSync(earlier).mtimeMs;

const leftOut = (report: string): boolean => {
  if (!existsSync(report)) {
    return false;
  }
  const parsed = readJson(report);
  return (
    isRecord(parsed) && Array.isArray(parsed["notRun"]) && parsed["notRun"].length > EMPTY_LENGTH
  );
};

export const markLeft = ({ base, ended, report }: Files): string => {
  if (!writtenAfter(ended, base) || leftOut(report)) {
    return NO_MARK;
  }
  return stringField(readJson(base), "mark");
};

if (import.meta.main) {
  const base = env("VERIFY_BASE");
  const mark = markLeft({
    base,
    ended: env("VERIFY_ENDED"),
    report: env("VERIFY_SHARD_REPORT"),
  });
  if (mark !== NO_MARK) {
    const target = env("VERIFY_MARK");
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(base, target);
    appendTo("GITHUB_OUTPUT", { mark });
  }
}
