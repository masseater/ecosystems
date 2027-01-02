import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vite-plus/test";

import { EXIT_FAILURE } from "#shared/runner.ts";

import { MAX_SUCCESSES } from "./start-release.ts";

/** @hime5 ecosystems.test.start-release-step.executable */
const EXECUTABLE = 0o755;

/** @hime5 ecosystems.test.start-release-step.exit-success */
const EXIT_SUCCESS = 0;

/** @hime5 ecosystems.test.start-release-step.step */
const STEP = 1;

/** @hime5 ecosystems.test.start-release-step.title */
const TITLE = "publish libs/fu4";

/** @hime5 ecosystems.test.start-release-step.gh */
const GH = `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require("node:fs");
const args = process.argv.slice(2);
appendFileSync(process.env.CALLS, [process.env.GH_REPO, ...args].join(" ") + "\\n");
if (args[0] === "api") {
  console.log(readFileSync(process.env.RUNS, "utf8"));
}
`;

/** @hime5 ecosystems.test.start-release-step.ended */
interface Ended {
  readonly status: number | null;
  readonly calls: string;
}

const afterEarlierSuccesses = (count: number): Ended => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "start-release-"));
  const inside = (name: string): string => path.join(directory.path, name);
  const workflowRuns = Array.from({ length: count }, (_run, id) => ({
    id,
    display_title: TITLE,
    conclusion: "success",
  }));
  writeFileSync(inside("gh"), GH, { mode: EXECUTABLE });
  writeFileSync(inside("runs.json"), JSON.stringify({ workflow_runs: workflowRuns }));
  const { status } = spawnSync(
    process.execPath,
    [path.join(import.meta.dirname, "start-release.ts")],
    {
      env: {
        CALLS: inside("calls"),
        GH_TOKEN: "token",
        GITHUB_REPOSITORY: "owner/name",
        GITHUB_RUN_ID: "100",
        GITHUB_SHA: "abc",
        PATH: [directory.path, path.dirname(process.execPath)].join(path.delimiter),
        RUNS: inside("runs.json"),
        RUN_TITLE: TITLE,
      },
    },
  );
  return { status, calls: readFileSync(inside("calls"), "utf8") };
};

test("starts the release workflow on main in the repository of the run", () => {
  const { status, calls } = afterEarlierSuccesses(MAX_SUCCESSES - STEP);

  expect(status).toBe(EXIT_SUCCESS);
  expect(calls).toContain("owner/name workflow run release.yml --ref main\n");
});

test("starts it too, but fails the run, when the workspace is published on this commit again and again", () => {
  const { status, calls } = afterEarlierSuccesses(MAX_SUCCESSES);

  expect(status).toBe(EXIT_FAILURE);
  expect(calls).toContain("owner/name workflow run release.yml --ref main\n");
});
