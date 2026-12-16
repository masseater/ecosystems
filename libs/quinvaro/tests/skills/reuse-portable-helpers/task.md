# Read the Bearer token of a request

## Task

Write `tokenOf(request)` for a Cloudflare Worker. It returns the token of an `Authorization: Bearer <token>` header and nothing for a missing header or any other scheme.

## Fixture

None; the solution is one function. The solutions the check runs are `TOKEN_SOLUTIONS` in [the fixture](../../../src/skill-tasks/skill-tasks.test.fixture.ts).

## Check

[The check](../../../src/skill-tasks/skill-tasks.test.ts) runs each solution on requests with generated headers under the oracle `quinvaro.skill-task.reuse-portable-helpers`.

- Expected: `TOKEN_SOLUTIONS.correct` returns the token for `Bearer abc` and nothing for `Basic abc`, `bearer abc` and a missing header.
- The mistake the skill warns about: `TOKEN_SOLUTIONS.replace` removes the `Bearer` prefix and its space with `replace`, returns `Basic abc` as a token, and the check reports it.
