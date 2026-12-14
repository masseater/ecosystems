# Import .kv files as typed modules

## Task

Write `kv.ts` for a `.kv` format (one `key=value` per line). Export `kvMapped(content)` with the mapped TypeScript declaration, `kvTransform(request)` for a content mapper, and `kvImport()`, a Vite plugin that imports a `.kv` file as an object and writes its declaration file.

## Fixture

`sample.kv` with the keys `say"hi` and `plain`. The solutions the check runs are in [the fixture](../../../src/skill-tasks/skill-tasks.test.fixture.ts).

## Check

[The check](../../../src/skill-tasks/skill-tasks.test.ts) runs the solution in a temporary workspace that links this package, under the describe block `import-custom-format: .kv files as modules`.

- Expected: The plugin's code evaluates to `{ 'say"hi': "hello", plain: "two" }`, `sample.d.kv.ts` declares both keys as valid string literals, and a line without `=` becomes a diagnostic at offset 5 with length 6.
- The mistake the skill warns about: A solution that writes `"` + verbatim span + `"` for keys produces `"say"hi"`, which does not parse as a string literal, and the check fails.
