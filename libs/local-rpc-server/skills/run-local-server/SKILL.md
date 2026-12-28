---
name: run-local-server
description: Use when a command-line tool, an agent hook or a desktop app needs a long-lived process on the same machine that answers typed requests, such as a server that keeps a model or an index in memory between runs, starts by itself when first asked, runs only once, refuses other users and stops when idle; when a web view must talk to a server that a desktop app started and reconnect after a restart; or when a login flow needs a short-lived local URL to be called back on. Covers localServer, appServer, connect, endpointContract and serveWeb from @r_masseater/local-rpc-server.
---

# run-local-server

Describe the requests as an Effect `RpcGroup`. Then choose who owns the process: `localServer` when the callers come and go, `appServer` when one app starts and ends it.

## Setup

```sh
vp add @r_masseater/local-rpc-server @r_masseater/node-repo effect @effect/platform-node-shared
```

`src/greetings.ts` holds the requests:

```ts
import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";

export const Greetings = RpcGroup.make(
  Rpc.make("Greet", { payload: { name: Schema.String }, success: Schema.String }),
);
```

`src/handlers.ts` answers them, and only the server loads it:

```ts
import { Effect } from "effect";

import { Greetings } from "./greetings.ts";

export const handlers = Greetings.toLayer({
  Greet: ({ name }) => Effect.succeed(`hello ${name}`),
});
```

`src/greeter.ts` is what the callers import and, started as a program, the server itself:

```ts
import { localServer } from "@r_masseater/local-rpc-server";
import { start } from "@r_masseater/node-repo/command";
import { Command } from "effect/cli";

import { Greetings } from "./greetings.ts";

export const greeter = localServer({
  owner: "my-tool",
  rpcs: Greetings,
  main: new URL(import.meta.url),
  stopAfter: "30 minutes",
});

if (import.meta.main) {
  const { handlers } = await import("./handlers.ts");
  start(
    { version: "0.0.0" },
    { command: Command.make("greeter", {}, () => greeter.serve(handlers)) },
  );
}
```

## Core Patterns

### Ask the server

```ts
const greeting = greeter.ask((client) => client.Greet({ name: "you" }), { within: "3 seconds" });
```

`ask` answers with an `Option`. It is `Option.none()` when no answer came within the time.

| `whenStopped`      | When no server is running                                | Use it for                                     |
| ------------------ | -------------------------------------------------------- | ---------------------------------------------- |
| `"skip"` (default) | starts one for the next time and answers `Option.none()` | hooks and suggestions, where speed comes first |
| `"wait"`           | starts one and waits for its answer, up to `within`      | commands that are useless without the answer   |

Errors of the request itself stay in the error channel.

With `"wait"`, a question whose server ends before it answers goes to the next server, so a request may be handled twice. Make a request that changes something safe to repeat, for example with an id that the handler remembers.

### Update the program

A server belongs to one version of the program: the requests in `rpcs`, the `package.json` above `main` and the time `main` was written. After any of these changes, `ask` starts a new server, and the old one stops by itself after `stopAfter`. While you edit only the handlers, the running server keeps the old code, so save `main` again to get a new one.

### Serve from a desktop app

```ts
import { appServer } from "@r_masseater/local-rpc-server";
import { Config, Effect } from "effect";

const serving = Effect.gen(function* serve() {
  const directory = yield* Config.String("APP_DATA_DIR");
  const parentPid = yield* Config.option(Config.String("APP_PID"));
  yield* appServer({ rpcs: Greetings, directory, parentPid })(handlers);
});
```

The server writes its address to `endpoint.json` in `directory` and stops when the process `parentPid` exits. `Option.none()` keeps it until it is interrupted.

### Connect from a web view

```ts
import { connect } from "@r_masseater/local-rpc-server/client";

const client = connect(Greetings, (file) => readTextFile(file));
```

`connect` runs in browsers and web views. Give it a way to read a file from the directory of the server. It reads the file again whenever the connection is lost, so it follows a server that restarted at another port.

A client in another language needs the file name, the host, the name of the token parameter and the schema of the file: `endpointContract()` returns them.

### Receive one callback

```ts
import { serveWeb } from "@r_masseater/local-rpc-server/web";

const url = serveWeb((request) => Promise.resolve(new Response(new URL(request.url).pathname)));
```

`serveWeb` needs `srvx`, answers at a free port of `127.0.0.1` and closes with the scope.

## Common Mistakes

### HIGH: Leaving `whenStopped` out where the answer is needed

```ts
const greeting = greeter.ask((client) => client.Greet({ name: "you" }), { within: "30 seconds" });
```

The first call only starts the server and answers `Option.none()` at once, whatever `within` says. Pass `whenStopped: "wait"`.

### HIGH: Importing the handlers at the top of the server definition

Every caller loads the module that holds `localServer`. A model or an index that it imports at the top is loaded by each hook run, which is what the server is for. Import the handlers inside `if (import.meta.main)`.

### MEDIUM: Bundling the server definition into its callers

`main` is started as a program of its own. In a bundled package, make the file that defines the server an entry of the build. Inlined into a caller, it would start that caller instead.

## Completion

- `ask` with `whenStopped: "wait"` answers on a machine where the server never ran.
- A second run of the server file ends at once with exit code 0.
- The server is gone after `stopAfter` without a request.

## 出典

- [localServer](../../src/local-server/local-server.ts) and [its tests, with the check of this skill](../../src/local-server/run-local-server.boundary.test.ts)
- [appServer](../../src/serve-rpcs/app-server.ts), [connect](../../src/connect/connect.ts) and [serveWeb](../../src/serve-web/serve-web.ts)
- [the task check](../../tests/skills/run-local-server/task.md)
