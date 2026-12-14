# Report lint findings from a command

## Task

Write `findings.ts` exporting `lintFindings(script)`, which runs `node <script>` and returns `{ clean, report }`. The script prints its findings to stdout and exits with 1 when it finds any.

## Fixture

`dirty.js`, which prints one finding and exits with 1, and `clean.js`, which exits with 0. The solutions the check runs are in [the fixture](../../../src/skill-tasks/skill-tasks.test.fixture.ts).

## Check

[The check](../../../src/skill-tasks/skill-tasks.test.ts) runs the solution in a temporary workspace that links this package, under the describe block `run-commands: a non-zero exit is an answer`.

- Expected: `dirty.js` gives `{ clean: false, report: "a.ts:1 unused variable" }` and `clean.js` gives `{ clean: true, report: "" }`, both without failing.
- The mistake the skill warns about: A solution built on `outputOf` fails with `CommandFailed` for `dirty.js`, and the check fails.
