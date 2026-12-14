# Lint the GitHub Actions workflows of this repository

`start/` is a repository whose workflows are in `start/.github/workflows/`, with `@r_masseater/fu4` installed. Set it up in `start/vite.config.ts` so that `fu4`, run in `start/`, checks them like this:

- Run every official check: actionlint's, zizmor's and the practices.
- The jobs of `ci.yml` run on a self-hosted runner labelled `gpu`. That label is real and must not be reported.
- The team is pinning its actions over the next weeks: report unpinned actions, but as warnings, so that they do not fail CI.
- `release.yml` reads tags, so it must keep its full-history checkout. Do not report that in `release.yml`; keep reporting it everywhere else.
- `vendored-sync.yml` is copied from another project. Do not lint it at all.
- The lint runs in CI without network access, so no check may query GitHub.

Write only `start/vite.config.ts`. The check runs with `FU4_TASK_DIR` set to the repository.

## Check

[The task check](../../../src/skill-tasks/lint-github-workflows/lint-github-workflows.test.ts) copies `start/`, writes the solution's `vite.config.ts` into it, runs `fu4` on the three workflows and checks each requirement above. To grade a solution, run `FU4_TASK_DIR=<repository> vp test run src/skill-tasks/lint-github-workflows/lint-github-workflows.test.ts` in the package directory. The expected configuration in [the fixture](../../../src/skill-tasks/lint-github-workflows/lint-github-workflows.test.fixture.ts) passes, and the same configuration with rule ids that leave out their plugin name fails.
