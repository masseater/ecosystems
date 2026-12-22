# Report lint findings from a command

## Task

Write `lintFindings(script)`, which runs `node -e <script>` and returns `{ clean, report }`. The script prints its findings and exits with 1 when it finds any.

## Fixture

A script that prints `a.ts:1 unused variable` and exits with 1, and one that exits with 0.

## Check

[The check](../../../src/process/run.test.ts) runs the solutions, under the describe block `skill task: run-commands`.

- Expected: `LINT_SOLUTIONS.correct` gives `{ clean: false, report: "a.ts:1 unused variable" }` and `{ clean: true, report: "" }`, both without failing.
- The mistake the skill warns about: `LINT_SOLUTIONS.oneString` passes the whole command line as the program, and reports a missing program instead of the finding.
