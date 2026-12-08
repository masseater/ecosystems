import { appendTo, env, field, ghJson, stringField } from "../shared/runner.ts";

/** @hime5 ecosystems.latest-verified.token GitHub token the action queries the Actions API with. */
const token = env("GH_TOKEN");

/** @hime5 ecosystems.latest-verified.repository Owner and name of the repository whose runs are compared. */
const repository = env("GITHUB_REPOSITORY");

/** @hime5 ecosystems.latest-verified.verify-job Name of the job whose success counts as verified. */
const verifyJob = env("VERIFY_JOB");

/** @hime5 ecosystems.latest-verified.run-number Number of the current run, against which later pushes are compared. */
const runNumber = Number(env("GITHUB_RUN_NUMBER"));

const arrayField = (value: unknown, key: string): readonly unknown[] => {
  const found = field(value, key);
  if (!Array.isArray(found)) {
    throw new TypeError(`${key} is not an array`);
  }
  return found;
};

/** @hime5 ecosystems.latest-verified.current API record of the run this action is part of. */
const current = ghJson([`repos/${repository}/actions/runs/${env("GITHUB_RUN_ID")}`], token);

/** @hime5 ecosystems.latest-verified.workflow Workflow id of the current run, so only runs of the same workflow are compared. */
const workflow = String(field(current, "workflow_id"));

/** @hime5 ecosystems.latest-verified.branch URL-encoded branch the current run was pushed to. */
const branch = encodeURIComponent(env("GITHUB_REF_NAME"));

/** @hime5 ecosystems.latest-verified.runs Recent push runs of the same workflow on the same branch. */
const runs = ghJson(
  [
    `repos/${repository}/actions/workflows/${workflow}/runs?branch=${branch}&event=push&per_page=100`,
  ],
  token,
);

/** @hime5 ecosystems.latest-verified.newer Runs on the branch started by pushes after the current one. */
const newer = arrayField(runs, "workflow_runs").filter(
  (candidate) => Number(field(candidate, "run_number")) > runNumber,
);

const jobsOf = (run: unknown): readonly unknown[] => {
  const id = String(field(run, "id"));
  return arrayField(
    ghJson([`repos/${repository}/actions/runs/${id}/jobs?per_page=100`], token),
    "jobs",
  );
};

const passed = (run: unknown): boolean =>
  jobsOf(run).some(
    (job) => stringField(job, "name") === verifyJob && field(job, "conclusion") === "success",
  );

/** @hime5 ecosystems.latest-verified.superseding First later push whose verify job passed, which makes the current run stale. */
const superseding = newer.find((run) => passed(run));
if (superseding === undefined) {
  appendTo("GITHUB_OUTPUT", { latest: "true" });
} else {
  console.log(
    `run ${String(field(superseding, "id"))} of a newer push passed ${verifyJob} and supersedes this one`,
  );
}
