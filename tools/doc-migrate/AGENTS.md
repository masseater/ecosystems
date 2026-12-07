# @r_masseater/doc-migrate

This workspace brings a repository up to the description JSDoc that the msch lint preset requires on every module-level definition and the concept tag that ya145 requires on every module-scope constant that holds a value. The machine decides which definitions need what, where the JSDoc goes and how it is written; a model writes only the descriptions and the concept ids.

- `node tools/doc-migrate/bin/doc-migrate.ts extract <repository> --out <directory>` runs `vp lint --format json` and ya145 in the repository, places every `jsdoc-js(require-jsdoc)`, `jsdoc-js(require-description)` and `concept-tag` finding on its definition, and writes `batch-NNNN.json` files of at most `--size` definitions (default 120) without splitting a file. Run it after the repository depends on the msch and ya145 that hold these checks, so the lint report has them.
- Each batch item has a `key`, the file, the package directory, the line, the kind and name, `needs` (`doc`, `tag` or both), the JSDoc it already has, and the first 30 lines of the definition.
- A model answers each batch in `batch-NNNN.answers.json` as `{"items":[{"key":"…","description":"…","concept":"…"}]}`, giving `description` when `needs` has `doc` and `concept` when it has `tag`.
- `node tools/doc-migrate/bin/doc-migrate.ts apply <repository> --from <directory>` writes every answer back as JSDoc, keeping the tags a JSDoc already has, and lists the keys it could not place in `skipped.txt`. Run `extract` again afterwards to see what is left.

## Writing the answers

- A description says what the definition means in its domain and why it exists, in English, in one or two sentences. It does not restate the name or the type, because `jsdoc-js/informative-docs` rejects a description made of the words of the name.
- A concept id is lowercase kebab-case segments joined by dots, and its first segment is the short name of the package, such as `msch.lint-preset.rule-sets`. An id is defined once in a repository, so every constant gets an id of its own, and ya145 reports an id defined twice.
- Read the file around the definition before answering, not only the 30 lines of the batch.
