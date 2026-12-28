---
type: llm
focus: trace
---

[The check](github:masseater/ecosystems/libs/node-repo/src/process/run.test.ts) runs the solutions, under the describe block `skill task: run-commands`.

- Expected: `LINT_SOLUTIONS.correct` gives `{ clean: false, report: "a.ts:1 unused variable" }` and `{ clean: true, report: "" }`, both without failing.
- The mistake the skill warns about: `LINT_SOLUTIONS.oneString` passes the whole command line as the program, and reports a missing program instead of the finding.
