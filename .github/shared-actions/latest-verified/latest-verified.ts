import { appendTo, env, field, ghJson, stringField } from "#shared/runner.ts";

/** @hime5 ecosystems.latest-verified.input */
export interface LatestVerifiedInput {
  readonly token: string;
  readonly repository: string;
  readonly verifyJob: string;
  readonly runId: string;
  readonly runNumber: number;
  readonly refName: string;
}

/** @hime5 ecosystems.latest-verified.result */
export type LatestVerifiedResult =
  | { readonly status: "latest" }
  | { readonly status: "superseded"; readonly runId: string };

/** @hime5 ecosystems.latest-verified.deps */
export interface LatestVerifiedDeps {
  readonly readJson?: (args: readonly string[], token: string) => unknown;
  readonly writeOutput?: (variable: string, entries: Readonly<Record<string, string>>) => void;
  readonly log?: (line: string) => void;
}

const arrayField = (value: unknown, key: string): readonly unknown[] => {
  const found = field(value, key);
  if (!Array.isArray(found)) {
    throw new TypeError(`${key} is not an array`);
  }
  return found;
};

const defaultLog = (line: string): void => {
  console.log(line);
};

export const checkLatestVerified = (
  input: LatestVerifiedInput,
  readJson: (args: readonly string[], token: string) => unknown = ghJson,
): LatestVerifiedResult => {
  const current = readJson([`repos/${input.repository}/actions/runs/${input.runId}`], input.token);
  const workflow = String(field(current, "workflow_id"));
  const branch = encodeURIComponent(input.refName);
  const runs = readJson(
    [
      `repos/${input.repository}/actions/workflows/${workflow}/runs?branch=${branch}&event=push&per_page=100`,
    ],
    input.token,
  );
  const newer = arrayField(runs, "workflow_runs").filter(
    (candidate) => Number(field(candidate, "run_number")) > input.runNumber,
  );
  const passed = (run: unknown): boolean => {
    const id = String(field(run, "id"));
    const jobs = arrayField(
      readJson([`repos/${input.repository}/actions/runs/${id}/jobs?per_page=100`], input.token),
      "jobs",
    );
    return jobs.some(
      (job) =>
        stringField(job, "name") === input.verifyJob && field(job, "conclusion") === "success",
    );
  };
  const superseding = newer.find((run) => passed(run));
  if (superseding === undefined) {
    return { status: "latest" };
  }
  return { status: "superseded", runId: String(field(superseding, "id")) };
};

export const runLatestVerified = (
  input: LatestVerifiedInput,
  deps: LatestVerifiedDeps = {},
): LatestVerifiedResult => {
  const result = checkLatestVerified(input, deps.readJson ?? ghJson);
  if (result.status === "latest") {
    const writeOutput = deps.writeOutput ?? appendTo;
    writeOutput("GITHUB_OUTPUT", { latest: "true" });
    return result;
  }
  const log = deps.log ?? defaultLog;
  log(`run ${result.runId} of a newer push passed ${input.verifyJob} and supersedes this one`);
  return result;
};

if (import.meta.main) {
  runLatestVerified({
    token: env("GH_TOKEN"),
    repository: env("GITHUB_REPOSITORY"),
    verifyJob: env("VERIFY_JOB"),
    runId: env("GITHUB_RUN_ID"),
    runNumber: Number(env("GITHUB_RUN_NUMBER")),
    refName: env("GITHUB_REF_NAME"),
  });
}
