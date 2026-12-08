import manifest from "@r_masseater/fu4/package.json" with { type: "json" };
import { runCli as runLinter } from "@r_masseater/lint-host";

import { failedWith } from "#/errors.ts";

import { format } from "./format.ts";
import { lint } from "./index.ts";
import { fu4Section, workflowPathspecs } from "./section.ts";

/**
 * Entry point of the executable that runs the shared linter command line with the fu4 settings
 * section.
 */
export const runCli = (): void => {
  runLinter({
    name: "fu4",
    version: manifest.version,
    description: manifest.description,
    section: fu4Section,
    pathspecs: workflowPathspecs,
    lint,
    format,
    failWith: failedWith,
  });
};
