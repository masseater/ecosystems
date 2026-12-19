# ecosystems

Follow `mstyle`, a skill in the `mstyle` plugin of [masseater/skills](github:masseater/skills) that says which skills to load in each situation. The project settings of Claude Code enable that plugin and `mstyle-principles`, and `vp install` puts the other skills in `.agents/skills/`.

Each workspace has its own AGENTS.md describing it and the rules that apply only there. Read it before changing that workspace.

This repository holds the toolchain that masseater publishes to npm under `@r_masseater/*`: the repository checks, the linters and their presets, the reader and linter of a text music format, and the libraries they need. [masseater/masseater.dev](github:masseater/masseater.dev), [masseater/mirucord](github:masseater/mirucord) and [masseater/skills](github:masseater/skills) use it only through npm, never through a link to this workspace.

## Tech stack

The base stack is TypeScript 7, Effect and Vite+.

## Commands

- `vp run verify` runs every check in this repository except the tests. The pre-push hook and the stop hook run it.
- `vp run ci` runs verify and every test. The `verify` workflow runs it on each push to main; tests do not run before a push.
- To run one test, run `vp test run <file>` in that package's directory.
- After a change, run `vp test run --since-last-run` at the repository root to run only the tests the change affects.
- Leave versions alone in a pull request. On each push to main, the `release` workflow runs `msch publish dispatch`, which starts the `publish` workflow for every workspace whose version is not out yet and whose dependencies are out with no change since their release, and `msch publish propose`, which opens or updates the release pull request that raises the versions of the workspaces changed since their last release, by Conventional Commits. Each `publish` run that publishes starts `release` again, so merging the release pull request publishes every wave of dependencies in CI. To publish one workspace by hand, dispatch `publish` on main with its directory, such as a directory under `libs/`.

## Rules

- Nothing here may depend on [masseater/masseater.dev](github:masseater/masseater.dev).
- Keep Cloudflare out of this repository. CI uses only the credential broker's remote cache grant.
- `.github/shared-actions/` holds the composite actions that every masseater repository calls as `masseater/ecosystems/.github/shared-actions/<name>@<sha>`, and `.github/workflows/finished.yml`, `maintain-caches.yml`, `publish.yml`, `release.yml`, `up-to-date.yml`, `update-branches.yml` and `verify-renovate.yml` are their reusable workflows. This repository's own workflows call the same actions as `$/.github/shared-actions/<name>`, so a change to them runs on the next push, and the apt packages its native jobs need are in `.github/linux-packages.txt`, the file the shared `setup` reads in every repository and `vpa --prepare` installs from outside CI. Each action is a directory with an `action.yml` and TypeScript that Node.js runs as is, without dependencies, and its tests sit next to it and run as the `actions` Vitest project. `msch ci` writes the references and the sha. The `credentials` action takes Cloudflare and Claude tokens from the credential broker, so never move those tokens into GitHub Secrets. This is the one use of this repository that other repositories make without npm.
- Run tests that use real repositories as upstream tests (the markdownlint test repositories, the gitleaks repositories) only on demand, from a bin command or a manual workflow, and never on a schedule or in `verify`.
- Build and check run on tsrs, and this repository does not depend on the `typescript` package except for the peers of upstream packages (`@eslint-react/*`, `@typescript-eslint/*`, `ts-api-utils`, `@tanstack/eslint-plugin-start`, and `typescript` 7 through `fallow-type-aware`). Remove the root `typescript` devDependency when those stop requiring it.
- With `linkWorkspacePackages` on, a catalog version equal to a workspace's version links the workspace, so msch lint loads real `typescript`. Keep the workspace version above the catalog's.
