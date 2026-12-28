---
type: llm
focus: trace
---

The check is the `add-injection-input-format` cases of [skill-tasks.test.ts](github:masseater/ecosystems/libs/injection-bisect/src/skill-tasks.test.ts), run with `vp test run src/skill-tasks.test.ts` in the package directory. The correct and wrong solutions it grades sit in the same file, and the inputs in [skill-tasks.test.fixture.ts](github:masseater/ecosystems/libs/injection-bisect/src/skill-tasks.test.fixture.ts).
