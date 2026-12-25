---
name: start-command
description: Use when writing the entry file of a Node.js command, script or repository tool with Effect, such as a CLI with subcommands, a codegen script or a check, so that it gets files, paths, child processes and an HTTP client, answers --help and --version, prints a failure as one line, exits with the right code and sends traces when the environment asks for them; or when a check must print what it found in files and exit with 1. Covers start from @r_masseater/node-repo/command and reportFindings from @r_masseater/node-repo/findings. For agent plugin hooks, use runHook from @r_masseater/agent-effect-plugins instead.
---

# start-command

Write the command with `effect/cli` in a module of its own. The entry file only calls `start` with the package manifest and an import of that module.

## Setup

```sh
vp add @r_masseater/node-repo @r_masseater/quinvaro effect @effect/platform-node-shared @effect/sql-sqlite-node string-width
```

`bin/titles.ts`:

```ts
#!/usr/bin/env node
import { start } from "@r_masseater/node-repo/command";

import manifest from "../package.json" with { type: "json" };

start(manifest, import("../src/cli.ts"));
```

`src/cli.ts`, which exports the command as `command`:

```ts
import { reportFindings } from "@r_masseater/node-repo/findings";
import { Effect, FileSystem } from "effect";
import { Argument, Command } from "effect/cli";

const file = Argument.String("file");

export const command = Command.make("titles", { file }, ({ file }) =>
  Effect.gen(function* check() {
    const fs = yield* FileSystem.FileSystem;
    const [first = ""] = (yield* fs.readFileString(file)).split("\n");
    const findings = first.startsWith("# ")
      ? []
      : [{ rule: "title", file, line: 1, message: "The first line must be a title." }];
    yield* reportFindings({ findings, files: 1 });
  }),
);
```

`node bin/titles.ts notes.md` prints the finding with its line and exits with 1, or prints a summary and exits with 0.

## Core Patterns

### Rely on what start provides

The command may require `FileSystem`, `Path`, `ChildProcessSpawner`, `Stdio`, `Terminal` and `HttpClient`. Give it anything else with `Command.provide(layer)`; a service that nobody provides is a type error at the `start` call.

The version that `--version` prints comes from the manifest, and the name in failure lines and traces from the command.

### Decide the exit code by failing

Fail with an error that has a `message` for the person who runs the command. `start` prints `<command>: <message>` and exits with 1. An error can choose another code:

```ts
import { Runtime, Schema } from "effect";

export class NothingToDo extends Schema.TaggedError<NothingToDo>()("NothingToDo", {
  message: Schema.String,
}) {
  public override readonly [Runtime.errorExitCode] = 3;
}
```

### Report findings

`reportFindings` takes everything the check found, also when that is nothing. It sorts the findings, prints each with the source line it points at, prints a summary, adds annotations in GitHub Actions and fails when there is at least one.

| Field             | Meaning                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| `rule`, `message` | What is wrong, and how to fix it                                                                |
| `file`            | Path from the current directory                                                                 |
| `line`, `column`  | Where it starts, counted from 1; leave both out for a whole file                                |
| `length`          | How many characters to underline                                                                |
| `excerpt`         | The text of that line, when the check read something else than the file on disk, as in a commit |

Next to `findings`, give the summary what was checked as `files`, `commits` or `packages`, and the number of `rules`.

### Send traces

Set `OTEL_EXPORTER_OTLP_ENDPOINT` and `OTEL_TRACES_EXPORTER=otlp`. The command, its HTTP requests and the programs it runs are then spans of one trace, which continues the trace in `TRACEPARENT` when there is one.

## Common Mistakes

### HIGH: Printing findings yourself

```ts
yield * Console.log(findings.map(({ file, message }) => `${file}: ${message}`).join("\n"));
```

The command exits with 0, so CI passes although the check found something. Pass the findings to `reportFindings`.

### MEDIUM: Importing the command at the top of the entry file

`import { command } from "../src/cli.ts"` loads everything before `start` turns on the compile cache. Pass `import("../src/cli.ts")`.

### MEDIUM: Calling process.exit

It ends the process before traces and usage counts are sent and before scopes close. Fail with an error instead.

## Completion

- `node bin/<name>.ts --version` prints the version of the package.
- An input with a problem prints the finding and exits with 1; a good input exits with 0.
- A failure prints one line that starts with the name of the command.

## 出典

- [start](../../src/command/index.ts) and [reportFindings](../../src/findings/report-findings.ts)
- [their tests, with the check of this skill](../../src/command/start-command.boundary.test.ts)
- [the task check](../../tests/skills/start-command/task.md)
