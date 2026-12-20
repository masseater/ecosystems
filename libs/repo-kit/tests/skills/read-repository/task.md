# read-repository

A check must list the TypeScript sources of a repository whose `node_modules` holds an installed dependency that Git ignores.

## Check

The check builds the repository with the fixtures and lists its sources both ways: [read-repository-skill.boundary.test.ts](../../../src/read-repository-skill.boundary.test.ts). It passes for `listedFiles`, which gives only `src/main.ts`, and fails for `walkDirectory`, which also gives the file inside `node_modules`.
