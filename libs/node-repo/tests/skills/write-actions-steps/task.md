# Read a pull request in an Actions step

## Task

Write `step.ts` exporting `pullRequestStep`, an Effect for a GitHub Actions step that reads the pull request numbered by `PR_NUMBER` in the workflow's repository and sets the step outputs `title` and `draft`.

## Fixture

A fake `HttpClient` that answers only `https://api.github.com/repos/octo/app/pulls/7`, and `GITHUB_REPOSITORY`, `GH_TOKEN`, `GITHUB_OUTPUT` and `PR_NUMBER` in the environment. The solutions the check runs are in [the fixture](../../../src/skill-tasks/skill-tasks.test.fixture.ts).

## Check

[The check](../../../src/skill-tasks/skill-tasks.test.ts) runs the solution in a temporary workspace that links this package, under the describe block `write-actions-steps: a step reads a pull request`.

- Expected: One request to `https://api.github.com/repos/octo/app/pulls/7` with `Bearer token-for-test`, success, and `title=Fix login` and `draft=false` in the output file.
- The mistake the skill warns about: A solution that passes `repos/<owner>/<repo>/pulls/7` as the path requests a doubled path, fails, and writes no outputs.
