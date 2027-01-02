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

/** @hime5 ecosystems.test.latest-verified.page-size */
const PAGE_SIZE = 100;

/** @hime5 ecosystems.test.latest-verified.first-page-id */
const FIRST_PAGE_ID = 1000;

/** @hime5 ecosystems.test.latest-verified.second-page-id */
const SECOND_PAGE_ID = 2000;

/** @hime5 ecosystems.test.latest-verified.first-page-highest-run */
const FIRST_PAGE_HIGHEST_RUN = 111;

/** @hime5 ecosystems.test.latest-verified.older-page-highest-run */
const OLDER_PAGE_HIGHEST_RUN = 209;

/** @hime5 ecosystems.test.latest-verified.base-input */
const BASE_INPUT: LatestVerifiedInput = {
  token: "gh-secret",
  repository: "masseater/ecosystems",
  verifyJob: "verify",
  deployJob: "deploy",
  runId: String(CURRENT_RUN_ID),
  runNumber: CURRENT_RUN_NUMBER,
  refName: "main",
};

/** @hime5 ecosystems.test.latest-verified.own-run */
const OWN_RUN: Readonly<Record<string, unknown>> = {
  "repos/masseater/ecosystems/actions/runs/100/jobs?per_page=100": {
    jobs: [
      { name: "verify", conclusion: "success" },
      { name: "deploy", conclusion: "" },
    ],
  },
  "repos/masseater/ecosystems/actions/runs/100": { workflow_id: WORKFLOW_ID },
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

test("reports latest when no newer run exists and avoids querying older run jobs", () => {
  const { queries, readJson } = apiRouter({
    ...OWN_RUN,
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100": {
      workflow_runs: [
        { id: OLDER_RUN_ID, run_number: OLDER_RUN_NUMBER },
        { id: CURRENT_RUN_ID, run_number: CURRENT_RUN_NUMBER },
      ],
    },
  });

  expect(checkLatestVerified(BASE_INPUT, readJson)).toStrictEqual({ status: "latest" });
  expect(queries).toStrictEqual([
    "gh-secret:repos/masseater/ecosystems/actions/runs/100/jobs?per_page=100",
    "gh-secret:repos/masseater/ecosystems/actions/runs/100",
    "gh-secret:repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100",
  ]);
});

test("reports superseded and stops checking remaining newer runs when a newer run passed verify", () => {
  const { queries, readJson } = apiRouter({
    ...OWN_RUN,
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100": {
      workflow_runs: [
        { id: NEWER_RUN_ID, run_number: NEWER_RUN_NUMBER },
        { id: NEWEST_RUN_ID, run_number: NEWEST_RUN_NUMBER },
      ],
    },
    "repos/masseater/ecosystems/actions/runs/201/jobs?filter=all&per_page=100": {
      jobs: [
        { name: "verify", conclusion: "success" },
        { name: "deploy", conclusion: "success" },
      ],
    },
    "repos/masseater/ecosystems/actions/runs/202/jobs?filter=all&per_page=100": {
      jobs: [
        { name: "verify", conclusion: "success" },
        { name: "deploy", conclusion: "success" },
      ],
    },
  });

  expect(checkLatestVerified(BASE_INPUT, readJson)).toStrictEqual({
    status: "superseded",
    runId: String(NEWER_RUN_ID),
  });
  expect(queries).toStrictEqual([
    "gh-secret:repos/masseater/ecosystems/actions/runs/100/jobs?per_page=100",
    "gh-secret:repos/masseater/ecosystems/actions/runs/100",
    "gh-secret:repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100",
    "gh-secret:repos/masseater/ecosystems/actions/runs/201/jobs?filter=all&per_page=100",
  ]);
});

test("reports latest when newer runs failed verify, have no conclusion yet, or only passed other jobs", () => {
  const { readJson } = apiRouter({
    ...OWN_RUN,
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=feat%2Fbranch&per_page=100": {
      workflow_runs: [
        { id: NEWER_RUN_ID, run_number: NEWER_RUN_NUMBER },
        { id: NEWEST_RUN_ID, run_number: NEWEST_RUN_NUMBER },
      ],
    },
    "repos/masseater/ecosystems/actions/runs/201/jobs?filter=all&per_page=100": {
      jobs: [
        { name: "verify", conclusion: "failure" },
        { name: "deploy", conclusion: "success" },
      ],
    },
    "repos/masseater/ecosystems/actions/runs/202/jobs?filter=all&per_page=100": {
      jobs: [{ name: "verify", conclusion: "" }],
    },
  });

  expect(checkLatestVerified({ ...BASE_INPUT, refName: "feat/branch" }, readJson)).toStrictEqual({
    status: "latest",
  });
});

/** @hime5 ecosystems.test.latest-verified.job */
interface Job {
  readonly name: string;
  readonly conclusion: string;
}

/** @hime5 ecosystems.test.latest-verified.newer-run */
interface NewerRun {
  readonly event: string;
  readonly attempts: readonly (readonly Job[])[];
}

/** @hime5 ecosystems.test.latest-verified.latest-attempt */
const LATEST_ATTEMPT = -1;

/** @hime5 ecosystems.test.latest-verified.verified */
const VERIFIED: Job = { name: "verify", conclusion: "success" };

const deployJob = (conclusion: string): Job => ({ name: "deploy", conclusion });

const jobsListed = (attempts: NewerRun["attempts"], filter: string | null): unknown => {
  if (filter === "all") {
    return { jobs: attempts.flat() };
  }
  return { jobs: attempts.at(LATEST_ATTEMPT) };
};

const github =
  ({ event, attempts }: NewerRun) =>
  ([endpoint = ""]: readonly string[]): unknown => {
    const { pathname, searchParams } = new URL(endpoint, "https://api.github.com");
    if (pathname.endsWith(`/runs/${String(NEWER_RUN_ID)}/jobs`)) {
      return jobsListed(attempts, searchParams.get("filter"));
    }
    if (pathname.endsWith("/runs")) {
      const asked = searchParams.get("event") ?? event;
      const listed = [{ id: NEWER_RUN_ID, run_number: NEWER_RUN_NUMBER, event }];
      return { workflow_runs: listed.filter((run) => run.event === asked) };
    }
    return { workflow_id: WORKFLOW_ID, jobs: [VERIFIED, deployJob("")] };
  };

const statusAfter = (newer: NewerRun): string =>
  checkLatestVerified(BASE_INPUT, github(newer)).status;

test("a run that a person started supersedes the older push, because it deploys too", () => {
  const attempts = [[VERIFIED, deployJob("success")]];

  expect(statusAfter({ event: "workflow_dispatch", attempts })).toBe("superseded");
});

test("a newer run whose deploy job is not listed yet, because GitHub may still leave it out, leaves the deploy to this one", () => {
  expect(statusAfter({ event: "schedule", attempts: [[VERIFIED]] })).toBe("latest");
});

test("a newer run whose deploy job waits for this one supersedes it", () => {
  const attempts = [[VERIFIED, { name: "deploy", conclusion: "" }]];

  expect(statusAfter({ event: "push", attempts })).toBe("superseded");
});

test("a scheduled run that passed verify and skips its deploy job leaves the deploy to this one", () => {
  const attempts = [[VERIFIED, deployJob("skipped")]];

  expect(statusAfter({ event: "schedule", attempts })).toBe("latest");
});

test("a scheduled run that deployed supersedes the older push", () => {
  const attempts = [[VERIFIED, deployJob("success")]];

  expect(statusAfter({ event: "schedule", attempts })).toBe("superseded");
});

test("a scheduled run whose deploy job waits for this one supersedes it", () => {
  const attempts = [[VERIFIED, deployJob("")]];

  expect(statusAfter({ event: "schedule", attempts })).toBe("superseded");
});

test("a newer run whose deploy job lost its place in the queue leaves the deploy to this one", () => {
  const attempts = [[VERIFIED, deployJob("cancelled")]];

  expect(statusAfter({ event: "push", attempts })).toBe("latest");
});

test("a newer run that deployed keeps superseding this one while it is run again", () => {
  const attempts = [[VERIFIED, deployJob("success")], [{ name: "verify", conclusion: "" }]];

  expect(statusAfter({ event: "push", attempts })).toBe("superseded");
});

test("fails when its own job is not listed under its id, because it could not tell newer deploys", () => {
  const named = { ...BASE_INPUT, deployJob: "ship" };

  expect(() => checkLatestVerified(named, apiRouter(OWN_RUN).readJson)).toThrow(
    "this run lists no job named ship",
  );
});

test("throws TypeError when workflow_runs is not an array", () => {
  const { readJson } = apiRouter({
    ...OWN_RUN,
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100": {
      workflow_runs: "invalid",
    },
  });

  expect(() => checkLatestVerified(BASE_INPUT, readJson)).toThrow("workflow_runs is not an array");
});

const numberedRuns = (
  firstId: number,
  highestRunNumber: number,
): readonly { readonly id: number; readonly run_number: number }[] =>
  Array.from({ length: PAGE_SIZE }, (_run, index) => ({
    id: firstId + index,
    run_number: highestRunNumber - index,
  }));

const failedJobRoutes = (
  runs: readonly { readonly id: number; readonly run_number: number }[],
): Readonly<Record<string, unknown>> =>
  Object.fromEntries(
    runs.map(({ id }) => [
      `repos/masseater/ecosystems/actions/runs/${String(id)}/jobs?filter=all&per_page=100`,
      { jobs: [{ name: "verify", conclusion: "failure" }] },
    ]),
  );

test("finds a superseding run on a later page of newer runs", () => {
  const pageOne = numberedRuns(FIRST_PAGE_ID, FIRST_PAGE_HIGHEST_RUN);
  const { queries, readJson } = apiRouter({
    ...OWN_RUN,
    ...failedJobRoutes(pageOne),
    "repos/masseater/ecosystems/actions/runs/300/jobs?filter=all&per_page=100": {
      jobs: [
        { name: "verify", conclusion: "success" },
        { name: "deploy", conclusion: "success" },
      ],
    },
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100": {
      workflow_runs: pageOne,
    },
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100&page=2": {
      workflow_runs: [{ id: SUPERSEDING_RUN_ID, run_number: NEWER_RUN_NUMBER }],
    },
  });

  expect(checkLatestVerified(BASE_INPUT, readJson)).toStrictEqual({
    status: "superseded",
    runId: String(SUPERSEDING_RUN_ID),
  });
  expect(queries.filter((route) => route.includes("/workflows/77/runs"))).toStrictEqual([
    "gh-secret:repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100",
    "gh-secret:repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100&page=2",
  ]);
});

test("stops reading pages after the page containing the current run number", () => {
  const pageOne = numberedRuns(FIRST_PAGE_ID, OLDER_PAGE_HIGHEST_RUN);
  const pageTwo = numberedRuns(SECOND_PAGE_ID, OLDER_PAGE_HIGHEST_RUN - PAGE_SIZE);
  const { queries, readJson } = apiRouter({
    ...OWN_RUN,
    ...failedJobRoutes([...pageOne, ...pageTwo]),
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100": {
      workflow_runs: pageOne,
    },
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100&page=2": {
      workflow_runs: pageTwo,
    },
  });

  expect(checkLatestVerified(BASE_INPUT, readJson)).toStrictEqual({ status: "latest" });
  expect(queries.filter((route) => route.includes("/workflows/77/runs"))).toStrictEqual([
    "gh-secret:repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100",
    "gh-secret:repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100&page=2",
  ]);
});

test("runLatestVerified logs without writing GITHUB_OUTPUT when superseded", () => {
  const outcome = runWithOutputFile({
    ...OWN_RUN,
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100": {
      workflow_runs: [{ id: SUPERSEDING_RUN_ID, run_number: NEWER_RUN_NUMBER }],
    },
    "repos/masseater/ecosystems/actions/runs/300/jobs?filter=all&per_page=100": {
      jobs: [
        { name: "verify", conclusion: "success" },
        { name: "deploy", conclusion: "success" },
      ],
    },
  });

  expect(outcome).toStrictEqual({
    exists: false,
    text: "",
    logs: ["run 300 is newer, passed verify and deploys itself, so it supersedes this one"],
  });
});

test("runLatestVerified writes latest=true to GITHUB_OUTPUT when no newer run passed verify", () => {
  const outcome = runWithOutputFile({
    ...OWN_RUN,
    "repos/masseater/ecosystems/actions/workflows/77/runs?branch=main&per_page=100": {
      workflow_runs: [],
    },
  });

  expect(outcome).toStrictEqual({
    exists: true,
    text: "latest=true\n",
    logs: [],
  });
});
