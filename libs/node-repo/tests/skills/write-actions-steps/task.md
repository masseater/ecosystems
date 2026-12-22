# Set a variable for the later steps

## Task

Write an Effect for a GitHub Actions step that makes `TARGET=main` an environment variable of every later step.

## Fixture

`GITHUB_ENV` names a file that the check reads as the runner does.

## Check

[The check](../../../src/actions/commands.test.ts) runs the solutions, under the describe block `skill task: write-actions-steps`.

- Expected: `TARGET_SOLUTIONS.correct` writes `TARGET=main` to the file.
- The mistake the skill warns about: `TARGET_SOLUTIONS.ownProcess` sets the variable of its own process, and the file stays empty.
