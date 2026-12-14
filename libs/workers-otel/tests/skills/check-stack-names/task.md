# Task: stop deploys of resources not named after the app

The Alchemy stack of our app `field-notes` declares a D1 database and an IP list (`Rules.List`). Several apps share the Cloudflare account. Name the stack and its resources after the app, and make the deploy fail whenever someone later adds a resource whose name does not start with the app name, with `@r_masseater/workers-otel`.

## Starting files and grading

The starting stack body is `SOLUTIONS.start` in [the task check](../../../src/name-app/skill-tasks.boundary.test.ts).

The check runs each stack body with `inMemoryState()` twice, once with a later D1 database named `field-notes-cache` and once with one named `cache`, and grades whether the stack succeeds. `SOLUTIONS.correct` succeeds with the first and fails with the second; `checkedFirst` (the check yielded before the resources) and `hyphenatedList` (the list named with `-`), the mistakes the skill warns about, and the starting stack do not. To grade another attempt, add its body to `SOLUTIONS` and a case that expects `{ wellNamed: true, misnamed: false }`.
