import { appendTo, env, field, ghJson, optionalEnv, stringField } from "../shared/runner.ts";
import { DURATIONS_PREFIX, chosenKey, firstAttemptPath } from "./durations.ts";

/** @hime5 ecosystems.durations-key.token GitHub token used for API calls that read the run and the cache list. */
const token = env("GH_TOKEN");

/** @hime5 ecosystems.durations-key.repository Owner and name of the repository whose caches are searched. */
const repository = env("GITHUB_REPOSITORY");

/** @hime5 ecosystems.durations-key.first-attempt First attempt of the current workflow run, whose start time limits which saved durations may be used. */
const attempt = ghJson([firstAttemptPath({ repository, runId: env("GITHUB_RUN_ID") })], token);

/** @hime5 ecosystems.durations-key.listed-caches Saved task-duration caches of the repository, newest first. */
const listed = field(
  ghJson(
    [
      "-X",
      "GET",
      `repos/${repository}/actions/caches`,
      "-f",
      `key=${DURATIONS_PREFIX}`,
      "-f",
      "sort=created_at",
      "-f",
      "direction=desc",
      "-f",
      "per_page=100",
    ],
    token,
  ),
  "actions_caches",
);

/** @hime5 ecosystems.durations-key.base-branch Branch whose durations may be reused, the pull request base or else the default branch. */
const base = optionalEnv("GITHUB_BASE_REF") ?? env("DEFAULT_BRANCH");

/** @hime5 ecosystems.durations-key.chosen-key Cache key of the durations every shard of this run splits tasks by, so all shards agree. */
const key = chosenKey({
  listed,
  refs: new Set([env("GITHUB_REF"), `refs/heads/${base}`]),
  startedAt: Date.parse(stringField(attempt, "run_started_at")),
});
console.log(
  `every shard of this run splits by ${key}, the newest durations saved before its first attempt started`,
);
appendTo("GITHUB_OUTPUT", { key });
