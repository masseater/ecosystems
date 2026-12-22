# Count the rules a plugin's callers use

## Task

Make the rules exported by the `my-rules` package (version 1.2.0) record how often callers use them, so that runs with `USAGE_METER_SPOOL` set report each rule.

## Fixture

`my-rules/package.json` in a temporary directory. The check imports the rules, calls `no-foo` once and exits.

## Check

[The check](../../../src/usage/count-export-usage.boundary.test.ts) runs the solutions and drains the counts, under the describe block `skill task: count-export-usage`.

- Expected: `METER_SOLUTIONS.correct` sends `no-foo` with 1 call and `no-bar` with 0 calls, both for `my-rules@1.2.0`.
- The mistake the skill warns about: `METER_SOLUTIONS.packageName` passes `"my-rules"` to `usageMeter`, and nothing is sent.
