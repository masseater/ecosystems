import { baseName } from "@r_masseater/path-kit";
import { Option, String as Str } from "effect";

import type { InputKind } from "#/config/index.ts";

/**
 * Directory where GitHub Actions workflow files live.
 * @hime5 fu4.kind.workflows-directory
 */
const WORKFLOWS = ".github/workflows/";

/**
 * Matches the .yml and .yaml extensions.
 * @hime5 fu4.kind.yaml-extension
 */
const YAML = /\.ya?ml$/u;

/**
 * Matches the file name of a composite or JavaScript action's metadata file.
 * @hime5 fu4.kind.action-file
 */
const ACTION = /^action\.ya?ml$/u;

/**
 * Matches the path of the Dependabot configuration file.
 * @hime5 fu4.kind.dependabot-file
 */
const DEPENDABOT = /^\.github\/dependabot\.ya?ml$/u;

/**
 * Matches the pre-commit configuration and hooks files.
 * @hime5 fu4.kind.pre-commit-file
 */
const PRE_COMMIT = /^\.pre-commit-(?:config|hooks)\.yaml$/u;

/** Decides from a path which kind of input a file is, or none when fu4 does not lint it. */
export const kindOf = (path: string): Option.Option<InputKind> => {
  if (DEPENDABOT.test(path)) {
    return Option.some("dependabot");
  }
  if (PRE_COMMIT.test(path)) {
    return Option.some("pre-commit");
  }
  if (ACTION.test(baseName(path))) {
    return Option.some("action");
  }
  if (Str.includes(WORKFLOWS)(path) && YAML.test(path)) {
    return Option.some("workflow");
  }
  return Option.none();
};
