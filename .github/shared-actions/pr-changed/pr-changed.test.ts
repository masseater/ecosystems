import { existsSync, mkdtempDisposableSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vite-plus/test";

import { appendTo } from "#shared/runner.ts";
import type { RunOptions } from "#shared/runner.ts";

import { hasChangedFile, runPrChanged } from "./pr-changed.ts";

/** @hime5 ecosystems.test.pr-changed.first-call */
const FIRST_CALL = 0;

/** @hime5 ecosystems.test.pr-changed.recorded-command */
interface RecordedCommand {
  readonly command: string;
  readonly args: readonly string[];
  readonly options: RunOptions | undefined;
}

test("hasChangedFile requires an exact line match rather than a substring match", () => {
  expect(hasChangedFile("package.json\npnpm-lock.yaml\nsrc/index.ts", "pnpm-lock.yaml")).toBe(true);
  expect(hasChangedFile("packages/a/pnpm-lock.yaml\npnpm-lock.yaml.bak", "pnpm-lock.yaml")).toBe(
    false,
  );
  expect(hasChangedFile("", "pnpm-lock.yaml")).toBe(false);
});

const readWritten = (file: string): string => {
  if (!existsSync(file)) {
    return "";
  }
  return readFileSync(file, "utf8");
};

const executePrChanged = (
  filesOutput: string,
): {
  readonly changed: boolean;
  readonly exists: boolean;
  readonly written: string;
  readonly calls: readonly RecordedCommand[];
} => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "pr-changed-"));
  const outputFile = path.join(directory.path, "output");
  const previousOutput = process.env["GITHUB_OUTPUT"];
  process.env["GITHUB_OUTPUT"] = outputFile;
  const calls: RecordedCommand[] = [];
  try {
    const changed = runPrChanged(
      { repo: "masseater/ecosystems", number: "42", file: "pnpm-lock.yaml", token: "tok-1" },
      {
        runCommand: (command, args, options) => {
          calls.push({ command, args, options });
          return filesOutput;
        },
        writeOutput: appendTo,
      },
    );
    return {
      changed,
      exists: existsSync(outputFile),
      written: readWritten(outputFile),
      calls,
    };
  } finally {
    process.env["GITHUB_OUTPUT"] = previousOutput ?? "";
  }
};

test("runPrChanged leaves GITHUB_OUTPUT untouched when target file is absent", () => {
  const outcome = executePrChanged("README.md\nvite.config.ts");

  expect(outcome.changed).toBe(false);
  expect(outcome.exists).toBe(false);
});

test("runPrChanged queries pull request files via gh api and writes changed=true when matched", () => {
  const outcome = executePrChanged("README.md\npnpm-lock.yaml");

  expect(outcome.changed).toBe(true);
  expect(outcome.written).toBe("changed=true\n");
  expect(outcome.calls[FIRST_CALL]).toStrictEqual({
    command: "gh",
    args: [
      "api",
      "repos/masseater/ecosystems/pulls/42/files",
      "--paginate",
      "--jq",
      ".[].filename",
    ],
    options: { env: { GH_TOKEN: "tok-1" } },
  });
});
