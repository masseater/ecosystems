# Import .kv files as typed modules

## Task

Write `kvFormat` for a `.kv` format (one `key=value` per line), so that importing a file gives an object, its declaration names every key, and a line without `=` is reported at its place.

## Fixture

A file with the lines `say"hi=hello` and `plain=two`, which the check writes into a temporary directory.

## Check

[The check](../../../src/define-format/import-custom-format.boundary.test.ts) loads the file through `kvFormat.vite()` and `kvFormat.transform`, under the describe block `skill task: import-custom-format`.

- Expected: `KV_SOLUTIONS.correct` evaluates to `{ 'say"hi': "hello", plain: "two" }`, writes a declaration in which the first key is `"say\"hi"`, and reports the line without `=` at offset 6 with length 6.
- The mistake the skill warns about: `KV_SOLUTIONS.quotesByHand` puts quotes around the place of the key, writes `"say"hi"`, and the check finds that the declaration does not parse.
