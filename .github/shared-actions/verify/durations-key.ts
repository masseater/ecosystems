import { appendTo, env, field, ghJson, optionalEnv, stringField } from "../shared/runner.ts";
import { DURATIONS_PREFIX, chosenKey, firstAttemptPath } from "./durations.ts";

/** @hime5 ecosystems.durations-key.token */
const token = env("GH_TOKEN");

/** @hime5 ecosystems.durations-key.repository */
const repository = env("GITHUB_REPOSITORY");

/** @hime5 ecosystems.durations-key.first-attempt */
const attempt = ghJson([firstAttemptPath({ repository, runId: env("GITHUB_RUN_ID") })], token);

/** @hime5 ecosystems.durations-key.listed-caches */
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

/** @hime5 ecosystems.durations-key.base-branch */
const base = optionalEnv("GITHUB_BASE_REF") ?? env("DEFAULT_BRANCH");

/** @hime5 ecosystems.durations-key.chosen-key */
const key = chosenKey({
  listed,
  refs: new Set([env("GITHUB_REF"), `refs/heads/${base}`]),
  startedAt: Date.parse(stringField(attempt, "run_started_at")),
});
console.log(
  `every shard of this run splits by ${key}, the newest durations saved before its first attempt started`,
);
appendTo("GITHUB_OUTPUT", { key });
