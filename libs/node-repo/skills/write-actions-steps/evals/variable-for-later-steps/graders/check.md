---
type: llm
focus: trace
---

[The check](github:masseater/ecosystems/libs/node-repo/src/actions/commands.test.ts) runs the solutions, under the describe block `skill task: write-actions-steps`.

- Expected: `TARGET_SOLUTIONS.correct` writes `TARGET=main` to the file.
- The mistake the skill warns about: `TARGET_SOLUTIONS.ownProcess` sets the variable of its own process, and the file stays empty.
