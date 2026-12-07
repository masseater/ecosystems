import { EXIT_FAILURE, env, optionalEnv, run } from "../shared/runner.ts";

/**
 * Branch name prefix of the pull requests that carry Claude's fixes for verify failures, used to
 * find older ones to close.
 * @hime5 ecosystems.autofix-publish.fix-prefix
 */
const FIX_PREFIX = "claude/fix-verify-";

if (run("git", ["rev-parse", "HEAD"]) === env("HEAD_SHA")) {
  console.log("::error::Claude did not commit a fix");
  process.exit(EXIT_FAILURE);
}

/**
 * GitHub App token from the credential broker, needed so a pushed fix triggers checks without
 * approval.
 * @hime5 ecosystems.autofix-publish.app-token
 */
const appToken = optionalEnv("GITHUB_APP_TOKEN");
if (appToken === undefined) {
  console.log(
    "::error::credentials.masseater.dev issued no GitHub App token; a push with GITHUB_TOKEN leaves the up-to-date check waiting for approval",
  );
  process.exit(EXIT_FAILURE);
}

/**
 * Process options that authenticate gh and git pushes with the GitHub App token.
 * @hime5 ecosystems.autofix-publish.gh-options
 */
const gh = { env: { GH_TOKEN: appToken } };

/**
 * Owner and name of the repository whose verify run failed.
 * @hime5 ecosystems.autofix-publish.repository
 */
const repository = env("GITHUB_REPOSITORY");

/**
 * Branch the fix commit is pushed to.
 * @hime5 ecosystems.autofix-publish.branch
 */
const branch = env("BRANCH");

/**
 * Link to the failed verify run, quoted in the fix pull request and in closing comments.
 * @hime5 ecosystems.autofix-publish.failed-run-url
 */
const failedRunUrl = env("FAILED_RUN_URL");
run("gh", ["auth", "setup-git"], gh);
run("git", ["push", "--no-verify", "origin", `HEAD:refs/heads/${branch}`], gh);
if (branch !== env("HEAD_BRANCH")) {
  const superseded = run(
    "gh",
    [
      "pr",
      "list",
      "--repo",
      repository,
      "--state",
      "open",
      "--json",
      "number,headRefName",
      "--jq",
      `.[] | select(.headRefName | startswith("${FIX_PREFIX}")) | .number`,
    ],
    gh,
  )
    .split("\n")
    .filter((number) => number !== "");
  for (const number of superseded) {
    run(
      "gh",
      [
        "pr",
        "close",
        number,
        "--repo",
        repository,
        "--delete-branch",
        "--comment",
        `Superseded by the fix for ${failedRunUrl}`,
      ],
      gh,
    );
  }
  const url = run(
    "gh",
    [
      "pr",
      "create",
      "--base",
      env("DEFAULT_BRANCH"),
      "--head",
      branch,
      "--title",
      run("git", ["log", "-1", "--format=%s"]),
      "--body",
      `Fixes verify failure ${failedRunUrl}`,
    ],
    gh,
  );
  run("gh", ["pr", "merge", url, "--squash", "--auto", "--delete-branch"], gh);
}
