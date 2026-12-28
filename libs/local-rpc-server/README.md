# @r_masseater/local-rpc-server

Keeps a server running on this machine for the tools that need it, and lets them ask it typed questions.

```ts
const greeting = greeter.ask((client) => client.Greet({ name: "you" }), { within: "3 seconds" });
```

A hook or a command that needs a large model or index cannot load it on every run. With local-rpc-server it asks a server instead. The first question starts the server, only one copy runs, only its owner can connect, and it stops when nobody asks any more.

```sh
vp add @r_masseater/local-rpc-server @r_masseater/node-repo effect @effect/platform-node-shared
```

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
    { version: "1.0.0" },
    { command: Command.make("greeter", {}, () => greeter.serve(handlers)) },
  );
}
```

The callers import this file, and `ask` starts the same file as the server. `Greetings` is an `RpcGroup` and `handlers` its `toLayer`, so only the server loads what the answers need.

## Core Concepts

- **Local server**: a process that outlives the tool that started it. `localServer` gives both sides of it, `serve` and `ask`.
- **App server**: a process that one app starts and ends, such as the backend of a desktop app. `appServer` serves it, and `connect` from `@r_masseater/local-rpc-server/client` reaches it from a web view.
- **Web handler**: `serveWeb` from `@r_masseater/local-rpc-server/web` answers plain HTTP at a free local port, for example for the callback of a login.

Requests are an Effect `RpcGroup`, so their inputs, answers and errors are typed on both sides.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/local-rpc-server": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)
