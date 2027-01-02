---
name: run-commands
description: Use when Effect code in a Node.js tool, script, hook or CI step must run another program, such as git, a linter or a build command, and read what it printed, show its output while it runs, or tell a non-zero exit code from a success; or when a tool must start a Node.js script that goes on after the tool has ended, such as an index update after a hook. Covers run and leaveRunning from @r_masseater/node-repo/process, and CommandFailed as the error tag that Effect.catchTag catches. For a server that later runs ask questions, use @r_masseater/local-rpc-server.
---

# run-commands

`run(program, args, options)` runs one program and succeeds with what it printed. Any exit code other than 0 is the failure `CommandFailed`, which carries the code, the output and a message to print.

## Setup

```sh
vp add @r_masseater/node-repo effect @effect/platform-node-shared
```

```ts
import { run } from "@r_masseater/node-repo/process";

export const branch = run("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
```

`run` needs `ChildProcessSpawner`, which `start` and `runHook` provide.

## Core Patterns

### Read the exit code as an answer

Linters, `grep` and `git diff --quiet` answer through the exit code. Catch the failure where a non-zero code is a normal answer:

```ts
import { run } from "@r_masseater/node-repo/process";
import { Effect } from "effect";

export const lintFindings = (script: string) =>
  run("node", [script]).pipe(
    Effect.as({ clean: true, report: "" }),
    Effect.catchTag("CommandFailed", ({ output }) =>
      Effect.succeed({ clean: false, report: output }),
    ),
  );
```

| Field of `CommandFailed` | Value                                                                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `code`                   | The exit code; 127 when the program was not found, 128 and more for a signal                                                              |
| `output`                 | What it wrote to stdout, as a success returns it                                                                                          |
| `message`                | The command, the code, and what it wrote to stdout and stderr (with `show: true`, the output already printed to the terminal is left out) |
| `command`                | The program and its arguments                                                                                                             |

### Show the output

`run("vp", ["run", "build"], { show: true })` also writes the output to the terminal as it comes. Use it for long commands that a person watches.

### Set the directory and the environment

`{ cwd, env }` go into the same options. `env` adds to the environment of the parent. Stdin is closed, so a program that asks for input does not wait. The program belongs to the process group of the caller, so stopping the caller with Ctrl+C or by its group stops the program too.

### Leave a script running

```ts
import { leaveRunning } from "@r_masseater/node-repo/process";

export const reindex = leaveRunning(new URL("./index-files.ts", import.meta.url), ["--all"]);
```

The script goes on after the caller has ended. What it prints is added to a log file of its own under `node-repo` in the user's cache directory. A log over 1 MiB is moved to `<log>.1` at the next start.

## Common Mistakes

### HIGH: Passing a command line as the program

`run("git status --short")` looks for a program with that whole name and fails with code 127. Pass the arguments in the second parameter. No shell expands globs, pipes or variables; run `sh` with `-c` when you need one.

### MEDIUM: Looking for warnings in the result

The result of a success is stdout only. Pass `show: true` to see the stderr of a command that succeeds.

## Completion

- A command that prints nothing gives `""`, and one that exits with 1 fails with `CommandFailed`.
- When the failure has code 127, the program is not on `PATH`.

## 出典

- [run](../../src/process/run.ts) and [its tests, with the check of this skill](../../src/process/run.test.ts)
- [leaveRunning](../../src/process/leave-running.ts) and [its tests](../../src/process/leave-running.boundary.test.ts)
- [the task check](evals/lint-findings/prompt.md)
