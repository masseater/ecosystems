# Tell whether a command removes files

## Task

Write `removes(command)` for a hook. It returns `true` when the shell command line would start `rm` in any way and `false` otherwise.

## Fixture

None; the solution is one function.

## Check

[The check](../../../src/read-launches/read-shell-commands.test.ts) runs each solution on a fixed list of command lines, under the describe block `skill task: read-shell-commands`.

- Expected: `REMOVES_SOLUTIONS.correct` is `true` for `find . -delete` and `sudo rm a`, and `false` for `echo rm`.
- The mistake the skill warns about: `REMOVES_SOLUTIONS.matchesText` looks for `rm` in the text, takes `echo rm` for a removal, misses `find . -delete`, and the check reports both.
