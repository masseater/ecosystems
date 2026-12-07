import manifest from "@r_masseater/fumx/package.json" with { type: "json" };
import { runMain } from "@r_masseater/node-repo/node-main";
import { Command } from "effect/cli";

import { convertCommand } from "./convert-command.ts";
import { languageServerCommand } from "./language-server.ts";
import { lintCommand } from "./lint-command.ts";
import { reportCommand } from "./song-report-command.ts";

/**
 * Root command line that groups linting, reporting, conversion and the language server.
 * @hime5 fumx.cli.root-command
 */
const command = Command.make("fumx").pipe(
  Command.withDescription(manifest.description),
  Command.withSubcommands([lintCommand, reportCommand, convertCommand, languageServerCommand]),
);

/**
 * Entry point of the executable that runs the root command with the Node runtime.
 * @internal
 */
export const runCli = (): void => {
  command.pipe(Command.run({ version: manifest.version }), runMain("fumx"));
};
