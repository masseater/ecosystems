# Count the rules a plugin's callers use

## Task

Make the rules exported by the `my-rules` package (version 1.2.0) record how often callers use them, so that runs with `USAGE_METER_SPOOL` set report each rule.

## Fixture

`my-rules/package.json`; the consumer writes `my-rules/index.ts`. The grader imports the rules, calls `no-foo` once and exits. The solutions the check runs are in [the fixture](../../../src/skill-tasks/skill-tasks.test.fixture.ts).

## Check

[The check](../../../src/skill-tasks/skill-tasks.test.ts) runs the solution in a temporary workspace that links this package, under the describe block `count-export-usage: a rule plugin counts its rules`.

- Expected: The spool holds `no-foo` with 1 call and `no-bar` with 0 calls, both for `my-rules@1.2.0`.
- The mistake the skill warns about: A solution that passes `"my-rules"` instead of `import.meta.url` to `usageMeter` writes no tally, and the check fails.
