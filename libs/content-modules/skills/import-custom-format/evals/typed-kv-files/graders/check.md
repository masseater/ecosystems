---
type: llm
focus: trace
---

[The check](github:masseater/ecosystems/libs/content-modules/src/define-format/import-custom-format.boundary.test.ts) loads the file through `kvFormat.vite()` and `kvFormat.transform`, under the describe block `skill task: import-custom-format`.

- Expected: `KV_SOLUTIONS.correct` evaluates to `{ 'say"hi': "hello", plain: "two" }`, writes a declaration in which the first key is `"say\"hi"`, and reports the line without `=` at offset 6 with length 6.
- The mistake the skill warns about: `KV_SOLUTIONS.quotesByHand` puts quotes around the place of the key, writes `"say"hi"`, and the check finds that the declaration does not parse.
