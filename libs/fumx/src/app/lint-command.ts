import { formatDiagnostic, lintMain, pathspecArgument } from "@masseater.dev/lint-host";
import manifest from "@r_masseater/fumx/package.json" with { type: "json" };
import { Command } from "effect/cli";

import { failedWith } from "#/shared/lib/errors.ts";

import { lint } from "./run-lint.ts";
import { lintSection, songPathspecs } from "./section.ts";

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

/** @internal */
export const lintCommand = Command.make(
  "lint",
  { pathspecs: pathspecArgument() },
  ({ pathspecs }) => lintMain(linter, pathspecs),
).pipe(Command.withDescription(linter.description));
