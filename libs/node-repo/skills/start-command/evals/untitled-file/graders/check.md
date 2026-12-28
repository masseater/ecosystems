---
type: llm
focus: trace
---

[The check](github:masseater/ecosystems/libs/node-repo/src/command/start-command.boundary.test.ts) runs [a command](github:masseater/ecosystems/libs/node-repo/src/command/titles.test.worklet.ts) that holds both solutions, under the describe block `skill task: start-command`.

- Expected: `TITLE_SOLUTIONS.correct` passes the findings to `reportFindings`, prints `untitled.md:1:1` with the line and exits with 1.
- The mistake the skill warns about: `TITLE_SOLUTIONS.printsItself` prints the findings itself and exits with 0.
