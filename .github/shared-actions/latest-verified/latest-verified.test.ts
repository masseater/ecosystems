import { existsSync, mkdtempDisposableSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vite-plus/test";

import { appendTo } from "#shared/runner.ts";

import { checkLatestVerified, runLatestVerified } from "./latest-verified.ts";
import type { LatestVerifiedInput } from "./latest-verified.ts";

/** @hime5 ecosystems.test.latest-verified.workflow-id */
const WORKFLOW_ID = 77;

/** @hime5 ecosystems.test.latest-verified.current-run-number */
const CURRENT_RUN_NUMBER = 10;

/** @hime5 ecosystems.test.latest-verified.older-run-number */
const OLDER_RUN_NUMBER = 9;

/** @hime5 ecosystems.test.latest-verified.newer-run-number */
const NEWER_RUN_NUMBER = 11;

/** @hime5 ecosystems.test.latest-verified.newest-run-number */
const NEWEST_RUN_NUMBER = 12;

/** @hime5 ecosystems.test.latest-verified.older-run-id */
const OLDER_RUN_ID = 99;

/** @hime5 ecosystems.test.latest-verified.current-run-id */
const CURRENT_RUN_ID = 100;

/** @hime5 ecosystems.test.latest-verified.newer-run-id */
const NEWER_RUN_ID = 201;

/** @hime5 ecosystems.test.latest-verified.newest-run-id */
const NEWEST_RUN_ID = 202;

/** @hime5 ecosystems.test.latest-verified.superseding-run-id */
const SUPERSEDING_RUN_ID = 300;

/** @hime5 ecosystems.test.latest-verified.base-input */
const BASE_INPUT: LatestVerifiedInput = {
  token: "gh-secret",
  repository: "masseater/ecosystems",
  verifyJob: "verify",
  runId: String(CURRENT_RUN_ID),
  runNumber: CURRENT_RUN_NUMBER,
  refName: "main",
};

const apiRouter = (
  routes: Readonly<Record<string, unknown>>,
): {
  readonly queries: string[];
  readonly readJson: (args: readonly string[], token: string) => unknown;
} => {
  const queries: string[] = [];
  return {
    queries,
    readJson: (args, token): unknown => {
      const [endpoint = ""] = args;
      queries.push(`${token}:${endpoint}`);
      return routes[endpoint];
    },
  };
};

const readOutputState = (
  outputFile: string,
  logs: readonly string[],
): { readonly exists: boolean; readonly text: string; readonly logs: readonly string[] } => {
  if (!existsSync(outputFile)) {
    return { exists: false, text: "", logs };
  }
  return { exists: true, text: readFileSync(outputFile, "utf8"), logs };
};

const runWithOutputFile = (
  routes: Readonly<Record<string, unknown>>,
): { readonly exists: boolean; readonly text: string; readonly logs: readonly string[] } => {
  using directory = mkdtempDisposableSync(path.join(tmpdir(), "latest-verified-"));
  const outputFile = path.join(directory.path, "output");
  const previousOutput = process.env["GITHUB_OUTPUT"];
  process.env["GITHUB_OUTPUT"] = outputFile;
  const logs: string[] = [];
  try {
    runLatestVerified(BASE_INPUT, {
      readJson: apiRouter(routes).readJson,
      writeOutput: appendTo,
      log: (line) => {
        logs.push(line);
      },
    });
    return readOutputState(outputFile, logs);
  } finally {
    process.env["GITHUB_OUTPUT"] = previousOutput ?? "";
  }
};

test("reports latest when no newer push run exists and avoids querying older run jobs", () => {
  const { queries, readJson } = apiRouter({
    "repos/masseater/ecosystems/actions/runs/100": { workflow_id: WORKFLOW_ID },
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&event=push&per_page=100": {
      workflow_runs: [
        { id: OLDER_RUN_ID, run_number: OLDER_RUN_NUMBER },
        { id: CURRENT_RUN_ID, run_number: CURRENT_RUN_NUMBER },
      ],
    },
  });

  expect(checkLatestVerified(BASE_INPUT, readJson)).toStrictEqual({ status: "latest" });
  expect(queries).toStrictEqual([
    "gh-secret:repos/masseater/ecosystems/actions/runs/100",
    "gh-secret:repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&event=push&per_page=100",
  ]);
});

test("reports superseded and stops checking remaining newer runs when a newer run passed verify", () => {
  const { queries, readJson } = apiRouter({
    "repos/masseater/ecosystems/actions/runs/100": { workflow_id: WORKFLOW_ID },
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&event=push&per_page=100": {
      workflow_runs: [
        { id: NEWER_RUN_ID, run_number: NEWER_RUN_NUMBER },
        { id: NEWEST_RUN_ID, run_number: NEWEST_RUN_NUMBER },
      ],
    },
    "repos/masseater/ecosystems/actions/runs/201/jobs?per_page=100": {
      jobs: [{ name: "verify", conclusion: "success" }],
    },
    "repos/masseater/ecosystems/actions/runs/202/jobs?per_page=100": {
      jobs: [{ name: "verify", conclusion: "success" }],
    },
  });

  expect(checkLatestVerified(BASE_INPUT, readJson)).toStrictEqual({
    status: "superseded",
    runId: String(NEWER_RUN_ID),
  });
  expect(queries).toStrictEqual([
    "gh-secret:repos/masseater/ecosystems/actions/runs/100",
    "gh-secret:repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&event=push&per_page=100",
    "gh-secret:repos/masseater/ecosystems/actions/runs/201/jobs?per_page=100",
  ]);
});

test("reports latest when newer runs failed verify, have no conclusion yet, or only passed other jobs", () => {
  const { readJson } = apiRouter({
    "repos/masseater/ecosystems/actions/runs/100": { workflow_id: WORKFLOW_ID },
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=feat%2Fbranch&event=push&per_page=100":
      {
        workflow_runs: [
          { id: NEWER_RUN_ID, run_number: NEWER_RUN_NUMBER },
          { id: NEWEST_RUN_ID, run_number: NEWEST_RUN_NUMBER },
        ],
      },
    "repos/masseater/ecosystems/actions/runs/201/jobs?per_page=100": {
      jobs: [
        { name: "verify", conclusion: "failure" },
        { name: "deploy", conclusion: "success" },
      ],
    },
    "repos/masseater/ecosystems/actions/runs/202/jobs?per_page=100": {
      jobs: [{ name: "verify", conclusion: "" }],
    },
  });

  expect(checkLatestVerified({ ...BASE_INPUT, refName: "feat/branch" }, readJson)).toStrictEqual({
    status: "latest",
  });
});

test("throws TypeError when workflow_runs is not an array", () => {
  const { readJson } = apiRouter({
    "repos/masseater/ecosystems/actions/runs/100": { workflow_id: WORKFLOW_ID },
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&event=push&per_page=100": {
      workflow_runs: "invalid",
    },
  });

  expect(() => checkLatestVerified(BASE_INPUT, readJson)).toThrow("workflow_runs is not an array");
});

test("runLatestVerified logs without writing GITHUB_OUTPUT when superseded", () => {
  const outcome = runWithOutputFile({
    "repos/masseater/ecosystems/actions/runs/100": { workflow_id: WORKFLOW_ID },
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&event=push&per_page=100": {
      workflow_runs: [{ id: SUPERSEDING_RUN_ID, run_number: NEWER_RUN_NUMBER }],
    },
    "repos/masseater/ecosystems/actions/runs/300/jobs?per_page=100": {
      jobs: [{ name: "verify", conclusion: "success" }],
    },
  });

  expect(outcome).toStrictEqual({
    exists: false,
    text: "",
    logs: ["run 300 of a newer push passed verify and supersedes this one"],
  });
});

test("runLatestVerified writes latest=true to GITHUB_OUTPUT when no newer push passed verify", () => {
  const outcome = runWithOutputFile({
    "repos/masseater/ecosystems/actions/runs/100": { workflow_id: WORKFLOW_ID },
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&event=push&per_page=100": {
      workflow_runs: [],
    },
  });

  expect(outcome).toStrictEqual({
    exists: true,
    text: "latest=true\n",
    logs: [],
  });
});
