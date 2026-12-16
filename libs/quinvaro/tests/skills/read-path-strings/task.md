# Tell whether a file lies under a root

## Task

Write `insideRoot(root, file)` for code that runs on Node.js and in Cloudflare Workers. It returns `true` when `file` is `root` or lies below it and `false` otherwise. Either path may use `/` or `\` as the separator.

## Fixture

None; the solution is one function. The solutions the check runs are `PATH_SOLUTIONS` in [the fixture](../../../src/skill-tasks/skill-tasks.test.fixture.ts).

## Check

[The check](../../../src/skill-tasks/skill-tasks.test.ts) runs each solution on generated roots and files under the oracle `quinvaro.skill-task.read-path-strings`.

- Expected: `PATH_SOLUTIONS.correct` agrees with the law for every generated pair, including `libs\msch` against `libs/msch/src/a.ts`.
- The mistake the skill warns about: `PATH_SOLUTIONS.startsWith` tests containment with `startsWith`, counts `libs/msch-tools/a.ts` as inside `libs/msch`, and the check reports it.
