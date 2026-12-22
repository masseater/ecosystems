# Keep a downloaded catalog

## Task

Write `catalog(download)`, which returns the path of a directory that holds a downloaded catalog and downloads it only when it is not there yet.

## Fixture

A `download` that writes `first.txt` and then fails the first time, and writes `first.txt` and `second.txt` the second time.

## Check

[The check](../../../src/local-state/keep-local-state.boundary.test.ts) asks for the catalog twice, under the describe block `skill task: keep-local-state`.

- Expected: `CATALOG_SOLUTIONS.correct` passes the download as `fill`, and the second call returns a directory with both files.
- The mistake the skill warns about: `CATALOG_SOLUTIONS.fillsLater` downloads into the directory after asking for it, and the second call returns a directory with `first.txt` only.
