import { appendTo, env, run } from "../shared/runner.ts";

/**
 * Repository path the step asks about.
 * @hime5 ecosystems.pr-changed.file
 */
const file = env("FILE");

/**
 * Whether the pull request touches the asked file, from the GitHub API list of its changed files.
 * @hime5 ecosystems.pr-changed.changed
 */
const changed = run(
  "gh",
  [
    "api",
    `repos/${env("REPO")}/pulls/${env("NUMBER")}/files`,
    "--paginate",
    "--jq",
    ".[].filename",
  ],
  { env: { GH_TOKEN: env("GH_TOKEN") } },
)
  .split("\n")
  .includes(file);
if (changed) {
  appendTo("GITHUB_OUTPUT", { changed: "true" });
}
