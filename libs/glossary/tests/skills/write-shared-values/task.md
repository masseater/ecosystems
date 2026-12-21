# Write the test files of a workspace

## Task

Write the `test.include` globs of a workspace whose tests sit under `src/`, so that every test file runs, whatever JavaScript or TypeScript extension it has.

## Fixture

None; the solution is a list of globs.

## Check

[The check](../../../src/write-shared-values.test.ts) matches each solution against test files and source files with every extension.

- Expected: `INCLUDE_SOLUTIONS.correct` selects `src/a.test.ts`, `src/ui/b.test.tsx` and `src/c.test.mjs`, and none of `src/a.ts` or `src/fixture.test.json`.
- The mistake the skill warns about: `INCLUDE_SOLUTIONS.handWritten` spells `src/**/*.test.ts`, misses `src/ui/b.test.tsx`, and the check reports it.
