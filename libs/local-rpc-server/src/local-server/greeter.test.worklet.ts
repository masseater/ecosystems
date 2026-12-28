import { start } from "@r_masseater/node-repo/command";
import { Effect, Schema } from "effect";
import { Command } from "effect/cli";
import { Rpc, RpcGroup } from "effect/rpc";

import { localServer } from "#/index.ts";

import { nameOf } from "./identity.ts";

/**
 * @hime5 local-rpc-server.test.local-server.greetings
 * @internal
 */
export const Greetings = RpcGroup.make(
  Rpc.make("Greet", { payload: { name: Schema.String }, success: Schema.String }),
);

/** @hime5 local-rpc-server.test.local-server.main */
const main = new URL(import.meta.url);

/** @hime5 local-rpc-server.test.local-server.owner */
const OWNER = "local-rpc-server-test";

/**
 * @hime5 local-rpc-server.test.local-server.place
 * @internal
 */
export const greeterPlace = nameOf(main, Greetings).pipe(
  Effect.map((name) => ({ owner: OWNER, name })),
);

/**
 * @hime5 local-rpc-server.test.local-server.greeter
 * @internal
 */
export const greeter = localServer({
  owner: OWNER,
  rpcs: Greetings,
  main,
  stopAfter: "1 second",
});

/** @hime5 local-rpc-server.test.local-server.handlers */
const handlers = Greetings.toLayer({
  Greet: ({ name }) => Effect.succeed(`hello ${name}`),
});

/** @hime5 local-rpc-server.test.local-server.command */
const command = Command.make("greeter", {}, () => greeter.serve(handlers));

if (import.meta.main) {
  start({ version: "0.0.0" }, { command });
}
