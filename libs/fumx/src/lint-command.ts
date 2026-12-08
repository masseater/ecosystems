import manifest from "@r_masseater/fumx/package.json" with { type: "json" };
import { formatDiagnostic, lintMain, pathspecArgument } from "@r_masseater/lint-host";
import { Command } from "effect/cli";

import { failedWith } from "#/errors.ts";

import { lint } from "./run-lint.ts";
import { lintSection, songPathspecs } from "./section.ts";

/**
 * How the shared lint host runs fumx: its config section, song pathspecs, lint function and finding
 * format.
 * @hime5 fumx.lint-command.linter
 */
const linter = {
  name: "fumx.lint",
  version: manifest.version,
  description:
    "Lints .fumx songs with the rules under fumx.lint in vite.config.ts and prints each finding",
  section: lintSection,
  pathspecs: songPathspecs,
  lint,
  format: formatDiagnostic,
  failWith: failedWith,
};

/**
 * The `lint` subcommand that checks .fumx songs with the rules set in vite.config.ts.
 * @internal
 * @hime5 fumx.lint-command.command
 */
export const lintCommand = Command.make(
  "lint",
  { pathspecs: pathspecArgument() },
  ({ pathspecs }) => lintMain(linter, pathspecs),
).pipe(Command.withDescription(linter.description));
