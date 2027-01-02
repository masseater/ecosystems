import { appendTo, env, field, ghJson, stringField } from "#shared/runner.ts";

/** @hime5 ecosystems.latest-verified.input */
export interface LatestVerifiedInput {
  readonly token: string;
  readonly repository: string;
  readonly verifyJob: string;
  readonly deployJob: string;
  readonly runId: string;
  readonly runNumber: number;
  readonly refName: string;
}

/** @hime5 ecosystems.latest-verified.verified-run */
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

/** @hime5 ecosystems.latest-verified.not-deploying */
const NOT_DEPLOYING: ReadonlySet<unknown> = new Set(["skipped", "cancelled"]);

/** @hime5 ecosystems.latest-verified.job */
interface Job {
  readonly name: string;
  readonly conclusion: unknown;
}

const jobsOf = (listed: unknown): readonly Job[] =>
  arrayField(listed, "jobs").map((job) => ({
    name: stringField(job, "name"),
    conclusion: field(job, "conclusion"),
  }));

const deploysItself = (
  jobs: readonly Job[],
  { verifyJob, deployJob }: LatestVerifiedInput,
): boolean =>
  jobs.some(({ name, conclusion }) => name === verifyJob && conclusion === "success") &&
  jobs.some(({ name, conclusion }) => name === deployJob && !NOT_DEPLOYING.has(conclusion));

const requireListed = (jobs: readonly Job[], deployJob: string): void => {
  if (!jobs.some(({ name }) => name === deployJob)) {
    throw new Error(
      `this run lists no job named ${deployJob}, so nothing tells whether a newer run deploys. The job that calls this action has no name of its own`,
    );
  }
};

export const checkLatestVerified = (
  input: LatestVerifiedInput,
  readJson: (args: readonly string[], token: string) => unknown = ghJson,
): LatestVerifiedResult => {
  const actions = `repos/${input.repository}/actions`;
  const read = (route: string): unknown => readJson([`${actions}/${route}`], input.token);
  requireListed(jobsOf(read(`runs/${input.runId}/jobs?per_page=100`)), input.deployJob);
  const workflow = String(field(read(`runs/${input.runId}`), "workflow_id"));
  const branch = encodeURIComponent(input.refName);
  const runs = read(`workflows/${workflow}/runs?branch=${branch}&per_page=100`);
  const superseding = arrayField(runs, "workflow_runs")
    .filter((candidate) => Number(field(candidate, "run_number")) > input.runNumber)
    .map((candidate) => String(field(candidate, "id")))
    .find((id) => deploysItself(jobsOf(read(`runs/${id}/jobs?filter=all&per_page=100`)), input));
  if (superseding === undefined) {
    return { status: "latest" };
  }
  return { status: "superseded", runId: superseding };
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
  log(
    `run ${result.runId} is newer, passed ${input.verifyJob} and deploys itself, so it supersedes this one`,
  );
  return result;
};

if (import.meta.main) {
  runLatestVerified({
    token: env("GH_TOKEN"),
    repository: env("GITHUB_REPOSITORY"),
    verifyJob: env("VERIFY_JOB"),
    deployJob: env("GITHUB_JOB"),
    runId: env("GITHUB_RUN_ID"),
    runNumber: Number(env("GITHUB_RUN_NUMBER")),
    refName: env("GITHUB_REF_NAME"),
  });
}
