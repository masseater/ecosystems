# Report a failed read in one line

## Task

Write `cli.ts`, a Node.js command named `notes` written with Effect. It prints the number of non-empty lines of the file given as its first argument. When the file cannot be read it must print exactly `notes: cannot read <path>` on stderr, with no stack trace, and exit with 1.

## Fixture

`program.ts` (the counting program) and `notes.txt` with three lines; the consumer writes the entry `cli.ts`. The solutions the check runs are in [the fixture](../../../src/skill-tasks/skill-tasks.test.fixture.ts).

## Check

[The check](../../../src/skill-tasks/skill-tasks.test.ts) runs the solution in a temporary workspace that links this package, under the describe block `run-effect-main: a CLI reports a failure in one line`.

- Expected: `node cli.ts notes.txt` prints `3` and exits with 0; `node cli.ts missing.txt` prints only `notes: cannot read missing.txt` and exits with 1.
- The mistake the skill warns about: An entry that runs the program with `NodeRuntime.runMain` and `NodeServices.layer` prints a log line with a stack trace, and the check fails.
