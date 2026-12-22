# Fail when a file has no title

## Task

Write a command named `titles` that takes one file and fails when its first line is not a Markdown title, showing the line.

## Fixture

A file `untitled.md` with the line `no title here`, which the check writes into a temporary directory.

## Check

[The check](../../../src/command/start-command.boundary.test.ts) runs [a command](../../../src/command/titles.test.worklet.ts) that holds both solutions, under the describe block `skill task: start-command`.

- Expected: `TITLE_SOLUTIONS.correct` passes the findings to `reportFindings`, prints `untitled.md:1:1` with the line and exits with 1.
- The mistake the skill warns about: `TITLE_SOLUTIONS.printsItself` prints the findings itself and exits with 0.
