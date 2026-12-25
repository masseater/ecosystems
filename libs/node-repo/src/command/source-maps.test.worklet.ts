import { findSourceMap } from "node:module";
import { fileURLToPath } from "node:url";

import { start } from "#/command/index.ts";

const { Console, Predicate } = await import("effect");
const { Command } = await import("effect/cli");

/** @hime5 node-repo.test.command.source-maps.effect */
const effect = fileURLToPath(import.meta.resolve("effect"));

/** @hime5 node-repo.test.command.source-maps.command */
const command = Command.make("source-maps", {}, () => {
  const isRead = Predicate.isNotUndefined(findSourceMap(effect));
  return Console.log(
    `on: ${String(process.sourceMapsEnabled)}, read for effect: ${String(isRead)}`,
  );
});

start({ version: "1.2.3" }, { command });
