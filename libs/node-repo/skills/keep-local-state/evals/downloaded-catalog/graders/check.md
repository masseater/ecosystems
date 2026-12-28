---
type: llm
focus: trace
---

[The check](github:masseater/ecosystems/libs/node-repo/src/local-state/keep-local-state.boundary.test.ts) asks for the catalog twice, under the describe block `skill task: keep-local-state`.

- Expected: `CATALOG_SOLUTIONS.correct` passes the download as `fill`, and the second call returns a directory with both files.
- The mistake the skill warns about: `CATALOG_SOLUTIONS.fillsLater` downloads into the directory after asking for it, and the second call returns a directory with `first.txt` only.
