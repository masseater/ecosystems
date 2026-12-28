---
type: llm
focus: trace
---

[The check](github:masseater/ecosystems/libs/quinvaro/src/http/reuse-portable-helpers.test.ts) runs each solution on requests with generated headers under the oracle `quinvaro.skill-task.reuse-portable-helpers`.

- Expected: `TOKEN_SOLUTIONS.correct` returns the token for `Bearer abc` and nothing for `Basic abc`, `bearer abc` and a missing header.
- The mistake the skill warns about: `TOKEN_SOLUTIONS.replace` removes the `Bearer` prefix and its space with `replace`, returns `Basic abc` as a token, and the check reports it.
