import { appendTo, env, field, ghJson, optionalEnv, stringField } from "../shared/runner.ts";
import { DURATIONS_PREFIX, chosenKey, firstAttemptPath } from "./durations.ts";

/**
 * GitHub token used for API calls that read the run and the cache list.
 * @hime5 ecosystems.durations-key.token
 */
const token = env("GH_TOKEN");

/**
 * Owner and name of the repository whose caches are searched.
 * @hime5 ecosystems.durations-key.repository
 */
const repository = env("GITHUB_REPOSITORY");

/**
 * First attempt of the current workflow run, whose start time limits which saved durations may be
 * used.
 * @hime5 ecosystems.durations-key.first-attempt
 */
const attempt = ghJson([firstAttemptPath({ repository, runId: env("GITHUB_RUN_ID") })], token);

/**
 * Saved task-duration caches of the repository, newest first.
 * @hime5 ecosystems.durations-key.listed-caches
 */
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

/**
 * Branch whose durations may be reused, the pull request base or else the default branch.
 * @hime5 ecosystems.durations-key.base-branch
 */
const base = optionalEnv("GITHUB_BASE_REF") ?? env("DEFAULT_BRANCH");

/**
 * Cache key of the durations every shard of this run splits tasks by, so all shards agree.
 * @hime5 ecosystems.durations-key.chosen-key
 */
const key = chosenKey({
  listed,
  refs: new Set([env("GITHUB_REF"), `refs/heads/${base}`]),
  startedAt: Date.parse(stringField(attempt, "run_started_at")),
});
console.log(
  `every shard of this run splits by ${key}, the newest durations saved before its first attempt started`,
);
appendTo("GITHUB_OUTPUT", { key });
