---
type: llm
focus: trace
---

[The check](github:masseater/ecosystems/libs/quinvaro/src/path/read-path-strings.test.ts) runs each solution on generated roots and files under the oracle `quinvaro.skill-task.read-path-strings`.

- Expected: `PATH_SOLUTIONS.correct` agrees with the law for every generated pair, including `libs\msch` against `libs/msch/src/a.ts`.
- The mistake the skill warns about: `PATH_SOLUTIONS.startsWith` tests containment with `startsWith`, counts `libs/msch-tools/a.ts` as inside `libs/msch`, and the check reports it.
