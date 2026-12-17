---
name: run-commands
description: Use when Effect code in a Node.js tool, script, hook or CI step must run another program, such as git, a linter or a build command, and either let its output pass through, check whether it exited with 0, read what it printed, or treat a non-zero exit code as an answer rather than a failure. Covers succeeds, mustSucceed, outputOf, finished, captured, plainText and CommandFailed from @r_masseater/node-repo/process.
---

# run-commands

`@r_masseater/node-repo/process` runs one program with arguments, without a shell, and gives five ways to read the result. Pick the function by what the exit code means to you.

## Setup

```sh
vp add @r_masseater/node-repo effect @effect/platform-node-shared
```

The functions require `ChildProcessSpawner` from `effect/process`; `runMain` from `@r_masseater/node-repo/node-main` provides it.

```ts
import { runMain } from "@r_masseater/node-repo/node-main";
import { outputOf } from "@r_masseater/node-repo/process";
import { Console, Effect } from "effect";

const branch = outputOf({ command: "git", args: ["rev-parse", "--abbrev-ref", "HEAD"] });

runMain("branch")(branch.pipe(Effect.flatMap(Console.log)));
```

## Core Patterns

### Choose the function by the exit code

| Function               | Returns                              | Non-zero exit              | Output                                                                                    |
| ---------------------- | ------------------------------------ | -------------------------- | ----------------------------------------------------------------------------------------- |
| `mustSucceed(command)` | `void`                               | fails with `CommandFailed` | passes through to the terminal                                                            |
| `succeeds(command)`    | `boolean`, true for exit code 0      | `false`                    | passes through to the terminal                                                            |
| `outputOf(command)`    | stdout, trimmed                      | fails with `CommandFailed` | stderr passes through                                                                     |
| `finished(command)`    | `{ output, code }`, stdout untrimmed | returned in `code`         | stderr passes through                                                                     |
| `captured(command)`    | `{ valid, output }`                  | `valid: false`             | nothing printed; `output` holds stdout and stderr, or only stdout with `output: "stdout"` |

The output that `outputOf`, `finished` and `captured` return has terminal control sequences such as ANSI colors removed; `plainText(stream)` decodes and cleans a byte stream of a process you spawned yourself the same way.

`CommandFailed` carries the message `<command> <args joined by spaces> failed`. A program that cannot start fails with a `PlatformError` in every function.

### Treat a finding as data, not as a failure

Linters, `git diff --quiet` and `grep` report their answer through the exit code. Read it with `finished`, `succeeds` or `captured`:

```ts
import { finished } from "@r_masseater/node-repo/process";
import { Effect } from "effect";

export const lintFindings = (script: string) =>
  finished({ command: "node", args: [script] }).pipe(
    Effect.map(({ output, code }) => ({ clean: code === 0, report: output.trim() })),
  );
```

### Set the directory and the environment

```ts
import { mustSucceed } from "@r_masseater/node-repo/process";

export const build = mustSucceed({
  command: "vp",
  args: ["run", "build"],
  cwd: "libs/app",
  env: { NODE_ENV: "production" },
});
```

- `env` adds to the parent's environment; it never replaces it.
- stdin is closed, so a program that asks for input reads end-of-file instead of waiting.
- `args` reach the program as they are: no shell expands globs, pipes or `$VARS`. Run `sh -c` explicitly when you need a shell.

### Stop a command

Interrupting the effect, for example with `Effect.timeout`, sends SIGTERM and then SIGKILL after `forceKillAfter` (default 10 seconds). Lower it for programs that ignore SIGTERM.

## Common Mistakes

### HIGH: Reading a command whose non-zero exit is an answer with outputOf

```ts
import { outputOf } from "@r_masseater/node-repo/process";

export const findings = outputOf({ command: "node", args: ["lint.js"] });
```

When the linter finds a problem and exits with 1, `outputOf` fails with `CommandFailed` and the findings it printed are lost. Use `finished` or `captured`.

### MEDIUM: Expecting outputOf to include stderr

`outputOf` and `finished` collect stdout only and let stderr through to the terminal. Use `captured` to read both streams together.

### MEDIUM: Passing a whole command line as command

`{ command: "git status --short", args: [] }` looks for a program named `git status --short`. Put the program in `command` and each argument in `args`.

## Completion

- Run the tool against a command that exits with 0 and one that exits with a non-zero code: the first returns its output, the second fails with `CommandFailed` only where you chose `mustSucceed` or `outputOf`.
- If a call fails with `PlatformError`, the program was not found on `PATH` or `cwd` does not exist.

## 出典

- [the process functions](../../src/process.ts) and [their tests](../../src/process.test.ts)
- [the task check](../../tests/skills/run-commands/task.md)
