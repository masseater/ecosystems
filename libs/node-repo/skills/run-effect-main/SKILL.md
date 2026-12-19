---
name: run-effect-main
description: Use when an Effect program must run as a Node.js command-line entry point or script, such as a CLI, a codegen script or a repository tool, and needs the Node services (files, paths, child processes, stdio), an HTTP client, OTLP tracing, a one-line error report and the right exit code, or when a child process must stop by itself once the process that started it exits. Covers runMain, runMainWith and whileParentAlive from @r_masseater/node-repo/node-main. For Claude Code hook scripts, run them with runHook from @r_masseater/node-repo/plugin-kit instead.
---

# run-effect-main

`runMain(serviceName)(program)` from `@r_masseater/node-repo/node-main` is the last line of an entry file. It provides the Node services and an HTTP client, exports traces over OTLP when the environment asks for it, prints a failure as one line and sets the exit code. Call it once, in the file Node runs; never in a module that other code imports.

## Setup

```sh
vp add @r_masseater/node-repo effect @effect/platform-node-shared
```

`@effect/platform-node-shared` is an optional peer dependency of the package, and `node-main` needs it. Node.js 26 or later runs the `.ts` entry directly.

```ts
import { runMain } from "@r_masseater/node-repo/node-main";
import { Console, Effect, FileSystem, Schema } from "effect";

class NotesUnreadable extends Schema.TaggedError<NotesUnreadable>()("NotesUnreadable", {
  message: Schema.String,
}) {}

const file = globalThis.process.argv[2] ?? "";

const program = Effect.gen(function* countLines() {
  const fs = yield* FileSystem.FileSystem;
  const text = yield* fs
    .readFileString(file)
    .pipe(Effect.mapError(() => NotesUnreadable.make({ message: `cannot read ${file}` })));
  yield* Console.log(String(text.split("\n").filter((line) => line.length > 0).length));
});

runMain("notes")(program);
```

`node notes.ts missing.txt` prints `notes: cannot read missing.txt` to stderr and exits with 1. A successful run exits with 0.

## Core Patterns

### Rely on the services runMain provides

The program may require `FileSystem`, `Path`, `ChildProcessSpawner`, `Stdio` and `Terminal` (provided from `@effect/platform-node-shared`), plus `HttpClient.HttpClient` (backed by `fetch`). Nothing else is provided: any other requirement is a type error at the `runMain` call.

### Provide your own services with runMainWith

```ts
import { runMainWith } from "@r_masseater/node-repo/node-main";
import { Console, Context, Effect, Layer } from "effect";

class Greeting extends Context.Service<Greeting, { readonly text: string }>()("Greeting") {}

const program = Effect.gen(function* greet() {
  const { text } = yield* Greeting;
  yield* Console.log(text);
});

runMainWith({
  serviceName: "greeter",
  services: Layer.succeed(Greeting, Greeting.of({ text: "hello" })),
})(program);
```

The `services` layer may itself require the Node services and the HTTP client; `runMainWith` provides them to it.

### Shape what the failure report prints

The report is built from the failure, with no stack trace:

| Failure                                             | stderr                                                                |
| --------------------------------------------------- | --------------------------------------------------------------------- |
| An error with a non-empty `message` field           | `<serviceName>: <message>`                                            |
| An error without a message                          | `<serviceName>: <Tag> (field: value, ...)`, listing its string fields |
| A defect such as a thrown `TypeError`               | `<serviceName>: TypeError: <message>`                                 |
| Interruption only, for example Ctrl-C               | nothing                                                               |
| An error whose `[Runtime.errorReported]` is `false` | nothing                                                               |

Give errors a `message` written for the person running the command. The exit code is 1 unless the error sets `[Runtime.errorExitCode]`:

```ts
import { Runtime, Schema } from "effect";

export class UsageError extends Schema.TaggedError<UsageError>()("UsageError", {
  message: Schema.String,
}) {
  public override readonly [Runtime.errorExitCode] = 2;
}
```

### Turn on tracing from the environment

`serviceName` is the OTLP resource name. Spans from `Effect.fn`, `Effect.withSpan`, the HTTP client and each child process are exported only when both of these are set:

```sh
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 OTEL_TRACES_EXPORTER=otlp node notes.ts notes.txt
```

An endpoint alone exports nothing, and without these variables the program runs with no exporter.

A child process gets the running span in `TRACEPARENT`, and a program started with a sampled `TRACEPARENT` joins that trace. A parent marked as not sampled, such as the one Claude Code gives its shell commands, is ignored, so the program starts a trace of its own.

To see which functions each span spends its time in, also set `OTEL_EXPORTER_OTLP_PROFILES_ENDPOINT` to the full URL of an OTLP profiles receiver. The program then samples its CPU every 10 ms and sends the samples as OTLP profiles, each linked to the span that was running. The OpenTelemetry Collector takes them at `/v1development/profiles` once it runs with `--feature-gates=service.profilesSupport` and has a `profiles` pipeline.

### Stop a child process when its parent exits

A process that another process starts, such as a resident server, wraps its program in `whileParentAlive` with the parent's pid, passed in by the parent:

```ts
import { runMain, whileParentAlive } from "@r_masseater/node-repo/node-main";
import { Effect, Option } from "effect";

const serve = Effect.never;

runMain("worker")(
  serve.pipe(whileParentAlive(Option.fromNullishOr(globalThis.process.env["PARENT_PID"]))),
);
```

It checks the pid every 2 seconds and ends the program when that process is gone. With `Option.none()` the program runs to its own end. The wrapped program's result is discarded.

## Common Mistakes

### HIGH: Running the program with NodeRuntime or Effect.runPromise

```ts
import { runMain } from "@effect/platform-node/NodeRuntime";
import { layer } from "@effect/platform-node/NodeServices";
import { Effect } from "effect";

const program = Effect.fail(new Error("cannot read notes.txt"));

runMain(program.pipe(Effect.provide(layer)));
```

This prints a log line with a stack trace instead of `notes: cannot read notes.txt`, provides no HTTP client, exports no traces and skips the usage flush that `runMain` runs. `Effect.runPromise` additionally leaves the Node services out and turns a failure into an unhandled rejection. Use `runMain` or `runMainWith` from `@r_masseater/node-repo/node-main`.

### MEDIUM: Calling process.exit inside the program

`process.exit` ends the process before scopes close, traces flush and usage counts are written. Fail with an error that carries the exit code instead, as `UsageError` above does.

### MEDIUM: Printing the error yourself as well

An error that the program already printed should set `[Runtime.errorReported] = false`, or `runMain` prints it a second time.

## Completion

- Run the entry with a failing input: stderr holds exactly one line that starts with the service name and a colon, and the exit code is the one you expect.
- Run it with a good input: exit code 0 and only the program's own output.
- If a requirement is reported at the `runMain` call, provide that service with `runMainWith`.

## 出典

- [runMain and runMainWith](../../src/run-main/run-main.ts)
- [the failure report](../../src/run-main/report.ts) and [its tests](../../src/run-main/report.test.ts)
- [whileParentAlive](../../src/watch-parent/parent-process.ts)
- [the task check](../../tests/skills/run-effect-main/task.md)
