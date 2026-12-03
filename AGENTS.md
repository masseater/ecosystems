# ecosystems

Follow `mstyle`, a skill in the `mstyle` plugin of [masseater/skills](github:masseater/skills) that says which skills to load in each situation. The project settings of Claude Code enable that plugin and `mstyle-principles`, and `vp install` puts the other skills in `.agents/skills/`.

Each workspace has its own AGENTS.md describing it and the rules that apply only there. Read it before changing that workspace.

This repository holds the toolchain that masseater publishes to npm under `@r_masseater/*`: the repository checks, the linters and their presets, the fumx parser, and the libraries they need. [masseater/masseater.dev](github:masseater/masseater.dev), [masseater/mirucord](github:masseater/mirucord) and [masseater/skills](github:masseater/skills) use it only through npm, never through a link to this workspace.

## Tech stack

The base stack is TypeScript 7, Effect and Vite+.

## Commands

- `vp run verify` runs every check in this repository except the tests. The pre-push hook and the stop hook run it.
- `vp run ci` runs verify and every test. The `verify` workflow runs it on each push to main; tests do not run before a push.
- To run one test, run `vp test run <file>` in that package's directory.
- After a change, run `vp test run --since-last-run` at the repository root to run only the tests the change affects.
- To publish, bump the version by hand in the pull request. After it merges, the `release` workflow starts the `publish` workflow for every workspace whose version is not out yet. To publish one workspace by hand, dispatch `publish` on main with its directory, such as a directory under `libs/`.

## Rules

- Turn on every check of the repository, such as lint rules and convention checks, through msch. Do not create checks anywhere else. A check whose reason is a behaviour of a format, tool or runtime lives in the engine of that format; a check whose reason is a choice the owner made lives in msch, written as a plugin of that engine.
- Do not write private repository names in this repository. Refer to a private repository by its repository ID.
- Do not write the owner's email address in this repository.
- Do not put copyrighted works such as songs or source videos in the repository.
- Every deviation from an upstream package is temporary. Put it only in the root `pnpm-workspace.yaml` (`overrides`, `patchedDependencies`, `packageExtensions`) or the root `Cargo.toml` (`[patch]`), and end its line with `# exit: <condition>` that msch exits can check.
- Nothing here may depend on [masseater/masseater.dev](github:masseater/masseater.dev).
- msch works in anyone's repository. Do not write the owner's name, npm scope, repositories or URLs into `libs/msch`; msch reads them from the repository it runs in. Its `owner-name` check fails on them.
- Keep Cloudflare out of this repository. CI uses only the credential broker's remote cache grant.
- `.github/shared-actions/` holds the composite actions that every masseater repository calls as `masseater/ecosystems/.github/shared-actions/<name>@<sha>`, and `.github/workflows/maintain-caches.yml` is their reusable workflow. They sit there, not in `.github/actions/`, because that directory holds this repository's own setup. Each action is a directory with an `action.yml` and TypeScript that Node.js runs as is, without dependencies, and its tests sit next to it and run as the `actions` Vitest project. `vpa ci` writes the references and the sha. The `credentials` action takes Cloudflare and Claude tokens from the credential broker, so never move those tokens into GitHub Secrets. This is the one use of this repository that other repositories make without npm.
- Run tests that use real repositories as upstream tests (the markdownlint test repositories, the gitleaks repositories) only on demand, from a bin command or a manual workflow, and never on a schedule or in `verify`. (owner, 2026-11-19)
- Write the test cases before implementing or fixing a linter rule, and put them in the package of the linter. A miss found afterwards is not acceptable. (owner, 2026-11-18)
- Build and check run on tsrs, and this repository does not depend on the `typescript` package except for the peers of upstream packages (`@eslint-react/*`, `@typescript-eslint/*`, `ts-api-utils`, `@tanstack/eslint-plugin-start`, and `typescript` 7 through `fallow-type-aware`). Remove the root `typescript` devDependency when those stop requiring it. Never lower a TypeScript version and never add an exemption to the `version-downgrade` check. (owner, 2026-11-28)
- With `linkWorkspacePackages` on, a catalog version equal to a workspace's version links the workspace, so msch lint loads real `typescript`. Keep the workspace version above the catalog's.
