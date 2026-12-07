import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vite-plus/test";

import { appendTo } from "./runner.ts";

/**
 * Appends entries to a fresh temporary runner file through the environment variable that names it,
 * and returns what ended up in the file.
 */
const written = (entries: Readonly<Record<string, string>>): string => {
  const directory = mkdtempSync(path.join(tmpdir(), "runner-"));
  const file = path.join(directory, "env");
  process.env["RUNNER_TEST_FILE"] = file;
  try {
    appendTo("RUNNER_TEST_FILE", entries);
    return readFileSync(file, "utf8");
  } finally {
    rmSync(directory, { recursive: true });
  }
};

test("a single-line value is written as name=value", () => {
  expect(written({ NAME: "value" })).toBe("NAME=value\n");
});

test("a multi-line value is written with a delimiter so its lines stay in one variable", () => {
  const text = written({ KEY: "first line\nsecond line" });
  const [header, first, second, footer] = text.trimEnd().split("\n");

  expect(header).toMatch(/^KEY<<ghadelimiter_[0-9a-f-]+$/u);
  expect(first).toBe("first line");
  expect(second).toBe("second line");
  expect(header).toBe(`KEY<<${footer}`);
});
