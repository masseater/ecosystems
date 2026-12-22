# Task: ban a package except in one workspace

The repository is a pnpm workspace with `libs/app` and `libs/legacy`. Make the check fail when a workspace declares `vitest`, because tests import from `vite-plus/test`, except for the `devDependencies` of `libs/legacy`, whose suite still runs on vitest.

## Check

[The check](../../../src/index.boundary.test.ts) runs the tool in a new repository with the expected settings. It expects no finding while only `libs/legacy` declares `vitest`, a `banned` finding for `libs/app/package.json` once `libs/app` depends on it, and a `banned` finding for `libs/legacy/package.json` when the exception is left out.
