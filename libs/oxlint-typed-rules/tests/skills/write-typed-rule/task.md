# write-typed-rule

`JSON.stringify` turns a `Map` or a `Set` into `{}`, and we keep shipping that bug.
We lint with `vp lint` (oxlint). Write `lint/serialize.ts`, an oxlint JS plugin whose `meta.name` is `serialize`, with a rule `no-stringify-collection` that reports the argument of `JSON.stringify(value)` whenever the type of `value` is a `Map`, `Set`, `ReadonlyMap` or `ReadonlySet`, including when the value may also be `undefined`, and stays quiet for arrays and plain objects.
Decide from the TypeScript type of the argument, not from variable names; `@r_masseater/oxlint-typed-rules` is installed.

## Check

The starting project, the expected reports and the solutions are in [skill-tasks.test.fixture.ts](../../../src/skill-tasks.test.fixture.ts). [skill-tasks.test.ts](../../../src/skill-tasks.test.ts) installs the built package into a temporary copy of the project, runs oxlint with the plugin and compares the reports.
Grade a consumer's file with `OXLINT_TYPED_RULES_RULE_CANDIDATE=<path to serialize.ts> vp test run src/skill-tasks.test.ts` in this package, after `vp run build`.
