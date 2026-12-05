import { runCli as runLinter } from "@masseater.dev/lint-host";
import manifest from "@r_masseater/fu4/package.json" with { type: "json" };

import { failedWith } from "#/shared/lib/errors.ts";

import { format } from "./format.ts";
import { lint } from "./index.ts";
import { fu4Section, workflowPathspecs } from "./section.ts";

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
