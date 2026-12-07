import { pathspecsOf, sectionOf } from "@r_masseater/lint-host";
import type { PathspecRequest } from "@r_masseater/lint-host";

import type { Fu4Config } from "#/config/index.ts";
import { flattenConfig } from "#/rule/index.ts";

/** Request for the files fu4 should lint, carrying its configuration section. */
export type PathspecInput = PathspecRequest<Fu4Config>;

/** Reads the fu4 part of the shared lint configuration and flattens it, with an empty default. */
export const fu4Section = sectionOf<Fu4Config>({
  name: "fu4",
  prepare: flattenConfig,
  fallback: {},
});

/**
 * Files fu4 lints by default (workflows, actions, Dependabot and pre-commit configs), excluding
 * vendored and generated files.
 */
export const workflowPathspecs = pathspecsOf({
  defaults: [
    ".github/workflows/*.yml",
    ".github/workflows/*.yaml",
    ":(glob)**/action.yml",
    ":(glob)**/action.yaml",
    ".github/dependabot.yml",
    ".github/dependabot.yaml",
    ".pre-commit-config.yaml",
    ".pre-commit-hooks.yaml",
  ],
  unowned: [":(exclude,attr:linguist-vendored)", ":(exclude,attr:linguist-generated)"],
});
