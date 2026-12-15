# Add the team's own checks to the workflow lint

`start/` is a repository with `@r_masseater/fu4` installed. It lints its GitHub Actions files with all of fu4's official checks, offline, so that no check queries GitHub. Configure that in `start/vite.config.ts`, and add two checks of the team's own, in a plugin named `ci`, both turned on as errors:

- `ci/job-timeout`: every job of a workflow under `.github/workflows/` must set `timeout-minutes`. Report a job that does not at the position of its job id.
- `ci/action-description`: every `action.yml` must have a top-level `description`. Report one that does not at line 1, column 1.

Put the rules in `start/rules.ts`. The check runs with `FU4_TASK_DIR` set to the repository.

## Check

[The task check](../../../src/skill-tasks/write-workflow-rules/write-workflow-rules.test.ts) copies `start/`, writes the solution's rules into it, runs `fu4` and expects the official checks to run and each team rule to report exactly the job without a timeout and the action without a description. To grade a solution, run `FU4_TASK_DIR=<repository> vp test run src/skill-tasks/write-workflow-rules/write-workflow-rules.test.ts` in the package directory. The expected rules in [the fixture](../../../src/skill-tasks/write-workflow-rules/write-workflow-rules.test.fixture.ts) pass, and a rule that leaves out its kinds, so that it never sees `action.yml`, fails.
