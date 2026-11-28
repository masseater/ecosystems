# @r_masseater/node-main

Runs an Effect program as a Node.js entry point with the Node services, an HTTP client and OTLP tracing already provided.

It requires Node.js 26 or later. `effect` is a peer dependency, so your program and this package share one copy of Effect.

```sh
vp add @r_masseater/node-main effect
```

## Run a program

`runMain` takes the service name that tracing reports and returns a function that runs a program.

```ts
import { runMain } from "@r_masseater/node-main";
import { Console, Effect } from "effect";

runMain("my-tool")(Console.log("hello").pipe(Effect.withSpan("greet")));
```

Traces, logs and metrics go to the OTLP endpoint named by the `OTEL_EXPORTER_OTLP_*` variables. When none is set, nothing is sent.

## Provide your own services

`runMainWith` also takes a layer. The program can then use the services the layer provides.

```ts
import { runMainWith } from "@r_masseater/node-main";
import { Effect, Layer } from "effect";

runMainWith({ serviceName: "my-tool", services: Layer.empty })(Effect.void);
```

## Failures

A failed program prints one line to standard error for each failure, `<service name>: <message>`, with no stack trace, and exits with code 1. A defect keeps its error name, as in `my-tool: TypeError: x is not a function`. An error without a message prints its name and its text fields instead, as in `my-tool: ReadError (directory: /x, reason: package.json is missing)`. An error that has already told the user what went wrong sets `[Runtime.errorReported]` to `false`, and nothing more is printed for it.

```ts
import { runMain } from "@r_masseater/node-main";
import { Effect, Runtime, Schema } from "effect";

class UsageError extends Schema.TaggedError<UsageError>()("UsageError", {
  message: Schema.String,
}) {}

class AlreadyPrinted extends Schema.TaggedError<AlreadyPrinted>()("AlreadyPrinted", {}) {
  readonly [Runtime.errorReported] = false;
}

runMain("my-tool")(Effect.fail(UsageError.make({ message: "usage: my-tool <file>" })));
```

## Stop with the parent

`whileParentAlive` races a program against a parent process. Pass the parent's pid as an `Option`. When the pid is `none`, the program runs to its end. When the parent exits, the program is interrupted.

```ts
import { whileParentAlive } from "@r_masseater/node-main";
import { Effect, Option } from "effect";

const watched = Effect.never.pipe(whileParentAlive(Option.some("12345")));
```

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/node-main": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)
