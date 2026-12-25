import { setTimeout as delay } from "node:timers/promises";

import { EXIT_FAILURE, env, field, ghJson, run } from "#shared/runner.ts";

/** @hime5 ecosystems.start-release.max-successes */
export const MAX_SUCCESSES = 3;

/** @hime5 ecosystems.start-release.first-wait */
const FIRST_WAIT = 5000;

/** @hime5 ecosystems.start-release.longest-wait */
const LONGEST_WAIT = 160_000;

/** @hime5 ecosystems.start-release.wait-growth */
const WAIT_GROWTH = 2;

/** @hime5 ecosystems.start-release.this-run */
export interface ThisRun {
  readonly id: number;
  readonly title: string;
}

export const isRepeating = (listed: unknown, { id, title }: ThisRun): boolean => {
  const runs = field(listed, "workflow_runs");
  if (!Array.isArray(runs)) {
    throw new TypeError("workflow_runs is not an array");
  }
  const endedWell = runs.filter(
    (one: unknown) =>
      field(one, "id") !== id &&
      field(one, "display_title") === title &&
      field(one, "conclusion") === "success",
  );
  return endedWell.length >= MAX_SUCCESSES;
};

const defaultSleep = (wait: number): Promise<void> => delay(wait);

export const answered = async <Answer>(
  request: () => Answer,
  sleep = defaultSleep,
  wait = FIRST_WAIT,
): Promise<Answer> => {
  try {
    return request();
  } catch (error) {
    if (wait > LONGEST_WAIT) {
      throw error;
    }
    console.log(`::warning::trying again in ${String(wait)} ms: ${String(error)}`);
    await sleep(wait);
    return answered(request, sleep, wait * WAIT_GROWTH);
  }
};

if (import.meta.main) {
  const token = env("GH_TOKEN");
  const repository = env("GITHUB_REPOSITORY");
  const title = env("RUN_TITLE");
  const commit = env("GITHUB_SHA");
  const access = { env: { GH_TOKEN: token, GH_REPO: repository } };
  const start = ["workflow", "run", "release.yml", "--ref", "main"];
  console.log(await answered(() => run("gh", start, access)));
  const runs = `repos/${repository}/actions/workflows/publish.yml/runs?head_sha=${commit}&per_page=100`;
  const listed = await answered(() => ghJson([runs], token));
  if (isRepeating(listed, { id: Number(env("GITHUB_RUN_ID")), title })) {
    console.log(
      `::error::${title} already ended with success ${String(MAX_SUCCESSES)} times on ${commit}. This run fails so that msch, which leaves a workspace alone on a commit on which its run failed, does not start it again there.`,
    );
    process.exitCode = EXIT_FAILURE;
  }
}
