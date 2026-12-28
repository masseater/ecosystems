---
type: llm
focus: trace
---

[The check](github:masseater/ecosystems/libs/node-repo/src/usage/count-export-usage.boundary.test.ts) runs the solutions and drains the counts, under the describe block `skill task: count-export-usage`.

- Expected: `METER_SOLUTIONS.correct` sends `no-foo` with 1 call and `no-bar` with 0 calls, both for `my-rules@1.2.0`.
- The mistake the skill warns about: `METER_SOLUTIONS.packageName` passes `"my-rules"` to `usageMeter`, and nothing is sent.
