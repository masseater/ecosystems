import { appendTo, env, field, ghJson, optionalEnv, stringField } from "../shared/runner.ts";
import { DURATIONS_PREFIX, chosenKey, firstAttemptPath } from "./durations.ts";

const token = env("GH_TOKEN");
const repository = env("GITHUB_REPOSITORY");
const attempt = ghJson([firstAttemptPath({ repository, runId: env("GITHUB_RUN_ID") })], token);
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
const base = optionalEnv("GITHUB_BASE_REF") ?? env("DEFAULT_BRANCH");
const key = chosenKey({
  listed,
  refs: new Set([env("GITHUB_REF"), `refs/heads/${base}`]),
  startedAt: Date.parse(stringField(attempt, "run_started_at")),
});
console.log(
  `every shard of this run splits by ${key}, the newest durations saved before its first attempt started`,
);
appendTo("GITHUB_OUTPUT", { key });
