import { appendTo, env, field, ghJson, stringField } from "../shared/runner.ts";

/**
 * GitHub token the action queries the Actions API with.
 * @hime5 ecosystems.latest-verified.token
 */
const token = env("GH_TOKEN");

/**
 * Owner and name of the repository whose runs are compared.
 * @hime5 ecosystems.latest-verified.repository
 */
const repository = env("GITHUB_REPOSITORY");

/**
 * Name of the job whose success counts as verified.
 * @hime5 ecosystems.latest-verified.verify-job
 */
const verifyJob = env("VERIFY_JOB");

/**
 * Number of the current run, against which later pushes are compared.
 * @hime5 ecosystems.latest-verified.run-number
 */
const runNumber = Number(env("GITHUB_RUN_NUMBER"));

/** Reads a field of an API response that must hold a list, failing otherwise. */
const arrayField = (value: unknown, key: string): readonly unknown[] => {
  const found = field(value, key);
  if (!Array.isArray(found)) {
    throw new TypeError(`${key} is not an array`);
  }
  return found;
};

/**
 * API record of the run this action is part of.
 * @hime5 ecosystems.latest-verified.current
 */
const current = ghJson([`repos/${repository}/actions/runs/${env("GITHUB_RUN_ID")}`], token);

/**
 * Workflow id of the current run, so only runs of the same workflow are compared.
 * @hime5 ecosystems.latest-verified.workflow
 */
const workflow = String(field(current, "workflow_id"));

/**
 * URL-encoded branch the current run was pushed to.
 * @hime5 ecosystems.latest-verified.branch
 */
const branch = encodeURIComponent(env("GITHUB_REF_NAME"));

/**
 * Recent push runs of the same workflow on the same branch.
 * @hime5 ecosystems.latest-verified.runs
 */
const runs = ghJson(
  [
    `repos/${repository}/actions/workflows/${workflow}/runs?branch=${branch}&event=push&per_page=100`,
  ],
  token,
);

/**
 * Runs on the branch started by pushes after the current one.
 * @hime5 ecosystems.latest-verified.newer
 */
const newer = arrayField(runs, "workflow_runs").filter(
  (candidate) => Number(field(candidate, "run_number")) > runNumber,
);

/** Lists the jobs of a workflow run through the API. */
const jobsOf = (run: unknown): readonly unknown[] => {
  const id = String(field(run, "id"));
  return arrayField(
    ghJson([`repos/${repository}/actions/runs/${id}/jobs?per_page=100`], token),
    "jobs",
  );
};

/** Tells whether a run's verify job concluded successfully. */
const passed = (run: unknown): boolean =>
  jobsOf(run).some(
    (job) => stringField(job, "name") === verifyJob && field(job, "conclusion") === "success",
  );

/**
 * First later push whose verify job passed, which makes the current run stale.
 * @hime5 ecosystems.latest-verified.superseding
 */
const superseding = newer.find((run) => passed(run));
if (superseding === undefined) {
  appendTo("GITHUB_OUTPUT", { latest: "true" });
} else {
  console.log(
    `run ${String(field(superseding, "id"))} of a newer push passed ${verifyJob} and supersedes this one`,
  );
}
