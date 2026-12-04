---
name: run-effect-main
description: >
  Use when an Effect program must run as a Node.js entry point with the Node services, an HTTP
  client and OTLP tracing provided: runMain, runMainWith, and whileParentAlive for a child
  process that must stop when its parent exits.
---

# run-effect-main

`runMain` is the one call that starts an Effect program in Node.js. It provides the Node services and a fetch based HTTP client, sends traces, logs and metrics over OTLP, and ends the process when the program ends.

## Setup

```sh
vp add @r_masseater/masseater-utils effect
```

## Start a program

```ts
import { runMain } from "@r_masseater/masseater-utils/node-main";
import { Console, Effect } from "effect";

runMain("my-tool")(Console.log("hello").pipe(Effect.withSpan("greet")));
```

The argument is the service name that tracing reports. Use the name of the tool, not the name of a file.

## Provide services of your own

```ts
import { runMainWith } from "@r_masseater/masseater-utils/node-main";
import { Effect, Layer } from "effect";

runMainWith({ serviceName: "my-tool", services: Layer.empty })(Effect.void);
```

`services` is built once and merged with the Node services, so the program can use everything it provides.

A failure prints one line, `<service name>: <message>`, and exits with code 1. Give a usage error or an unreadable input a message that tells the user what to do, because the line is all they see. An error without a `message` field prints only its name and its text fields, which reads worse than a sentence. An error that already printed its own report sets `[Runtime.errorReported]` to `false`, so nothing more is printed for it.

## Stop a child with its parent

```ts
import { whileParentAlive } from "@r_masseater/masseater-utils/node-main";
import { Effect, Option } from "effect";

const watched = Effect.never.pipe(whileParentAlive(Option.some("12345")));
```

`whileParentAlive` checks the parent pid every two seconds. With `Option.none()` the program is never interrupted.

## Common mistakes

### Calling `NodeRuntime.runMain` directly

Wrong:

```ts
import { runMain } from "@effect/platform-node/NodeRuntime";

runMain(program);
```

Correct:

```ts
import { runMain } from "@r_masseater/masseater-utils/node-main";

runMain("my-tool")(program);
```

The direct call has no tracing and none of the services the program expects.

This skill describes [`src/app`](../../src/app), [`src/features/run-main`](../../src/features/run-main), [`src/features/watch-parent`](../../src/features/watch-parent) and [`README.md`](../../README.md).
