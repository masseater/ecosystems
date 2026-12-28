---
type: llm
focus: trace
---

[The check](github:masseater/ecosystems/libs/local-rpc-server/src/local-server/run-local-server.boundary.test.ts) runs the solution, under the describe block `skill task: run-local-server`.

- Expected: `FIRST_ANSWER_SOLUTIONS.correct` passes `whenStopped: "wait"` and gets `Option.some("hello you")`.
- The mistake the skill warns about: `FIRST_ANSWER_SOLUTIONS.skipsTheFirst` leaves `whenStopped` out, starts the server and gets `Option.none()` the first time.
