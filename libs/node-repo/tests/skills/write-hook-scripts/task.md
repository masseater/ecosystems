# Refuse npm in a PreToolUse hook

## Task

Write `guard.ts`, a Claude Code PreToolUse hook for the Bash tool written with Effect. When the command is an `npm` command, Claude Code must be told `Use vp instead of npm.`; any other command passes silently.

## Fixture

`program.ts` with the hook program; the consumer writes the entry `guard.ts`. The solutions the check runs are in [the fixture](../../../src/skill-tasks/skill-tasks.test.fixture.ts).

## Check

[The check](../../../src/skill-tasks/skill-tasks.test.ts) runs the solution in a temporary workspace that links this package, under the describe block `write-hook-scripts: a PreToolUse hook blocks a command`.

- Expected: The payload for `npm install` gives exit code 2, an empty stdout and `Use vp instead of npm.` on stderr; the payload for `vp install` gives exit code 0 and no output.
- The mistake the skill warns about: An entry that runs the hook with `runMain` exits with 2 but writes nothing to stderr, and the check fails.
