import { Command } from "effect/cli";

import manifest from "#package.json" with { type: "json" };

import { changedCommand } from "./changed-command.ts";
import { checksCommand } from "./checks-command.ts";
import { judgeCommand } from "./judge-command.ts";
import { LOOKUP_COMMANDS } from "./lookup-commands.ts";
import { publishCommand } from "./publish-command.ts";
import { runCli } from "./runtime.ts";
import { unbumpedCommand } from "./unbumped-command.ts";
import { wakeCommand } from "./wake-command.ts";

const msch = checksCommand.pipe(
  Command.withSubcommands([
    changedCommand,
    judgeCommand,
    publishCommand,
    unbumpedCommand,
    wakeCommand,
    ...LOOKUP_COMMANDS,
  ]),
);

/** @internal */
export const runMsch = (): void => {
  runCli("msch")(Command.run(msch, { version: manifest.version }));
};
