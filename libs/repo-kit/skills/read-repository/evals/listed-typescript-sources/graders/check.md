---
type: llm
focus: trace
---

The check builds the repository with the fixtures and lists its sources both ways: [read-repository-skill.boundary.test.ts](github:masseater/ecosystems/libs/repo-kit/src/read-repository-skill.boundary.test.ts). It passes for `listedFiles`, which gives only `src/main.ts`, and fails for `walkDirectory`, which also gives the file inside `node_modules`.
