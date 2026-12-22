---
name: run-local-server
description: Use when a command-line tool, an agent hook or a desktop app needs a long-lived process on the same machine that answers typed requests, such as a server that keeps a model or an index in memory between runs, starts by itself when first asked, runs only once, refuses other users and stops when idle; when a web view must talk to a server that a desktop app started and reconnect after a restart; or when a login flow needs a short-lived local URL to be called back on. Covers localServer, appServer, connect, endpointContract and serveWeb from @r_masseater/morvexa.
---

# run-local-server

Describe the requests as an Effect `RpcGroup`. Then choose who owns the process: `localServer` when the callers come and go, `appServer` when one app starts and ends it.

## Setup

```sh
vp add @r_masseater/morvexa @r_masseater/node-repo effect @effect/platform-node-shared
```

`src/greeter.ts`, loaded by the callers, holds no handler:

```ts
import { localServer } from "@r_masseater/morvexa";
import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";

export const Greetings = RpcGroup.make(
  Rpc.make("Greet", { payload: { name: Schema.String }, success: Schema.String }),
);

export const greeter = localServer({
  owner: "my-tool",
  rpcs: Greetings,
  main: new URL("./serve.ts", import.meta.url),
  stopAfter: "30 minutes",
});
```

`src/serve.ts`, the file that `main` names, runs the server:

```ts
import { start } from "@r_masseater/node-repo/command";
import { Effect } from "effect";
import { Command } from "effect/cli";

import { Greetings, greeter } from "./greeter.ts";

const handlers = Greetings.toLayer({ Greet: ({ name }) => Effect.succeed(`hello ${name}`) });

start(
  { version: "0.0.0" },
  { command: Command.make("greeter", {}, () => greeter.serve(handlers)) },
);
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

### Serve from a desktop app

```ts
import { appServer } from "@r_masseater/morvexa";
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
import { connect } from "@r_masseater/morvexa/client";

const client = connect(Greetings, (file) => readTextFile(file));
```

`connect` runs in browsers and web views. Give it a way to read a file from the directory of the server. It reads the file again whenever the connection is lost, so it follows a server that restarted at another port.

A client in another language needs the file name, the host, the name of the token parameter and the schema of the file: `endpointContract()` returns them.

### Receive one callback

```ts
import { serveWeb } from "@r_masseater/morvexa/web";

const url = serveWeb((request) => Promise.resolve(new Response(new URL(request.url).pathname)));
```

`serveWeb` needs `srvx`, answers at a free port of `127.0.0.1` and closes with the scope.

## Common Mistakes

### HIGH: Leaving `whenStopped` out where the answer is needed

```ts
const greeting = greeter.ask((client) => client.Greet({ name: "you" }), { within: "30 seconds" });
```

The first call only starts the server and answers `Option.none()` at once, whatever `within` says. Pass `whenStopped: "wait"`.

### HIGH: Importing the handlers next to the server definition

Every caller loads the module that holds `localServer`. A model or an index imported there is loaded by each hook run, which is what the server is for. Import the handlers only in the file that `main` names.

### MEDIUM: Naming a `main` that the package does not ship

`main` is resolved when the caller runs. In a bundled package, make the server file an entry of the build and point `main` at the built file.

## Completion

- `ask` with `whenStopped: "wait"` answers on a machine where the server never ran.
- A second run of the server file ends at once with exit code 0.
- The server is gone after `stopAfter` without a request.

## 出典

- [localServer](../../src/local-server/local-server.ts) and [its tests, with the check of this skill](../../src/local-server/run-local-server.boundary.test.ts)
- [appServer](../../src/serve-rpcs/app-server.ts), [connect](../../src/connect/connect.ts) and [serveWeb](../../src/serve-web/serve-web.ts)
- [the task check](../../tests/skills/run-local-server/task.md)
