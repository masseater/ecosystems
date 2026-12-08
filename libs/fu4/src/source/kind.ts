import { baseName } from "@r_masseater/path-kit";
import { Option, String as Str } from "effect";

import type { InputKind } from "#/config/index.ts";

/** @hime5 fu4.kind.workflows-directory Directory where GitHub Actions workflow files live. */
const WORKFLOWS = ".github/workflows/";

/** @hime5 fu4.kind.yaml-extension Matches the .yml and .yaml extensions. */
const YAML = /\.ya?ml$/u;

/** @hime5 fu4.kind.action-file Matches the file name of a composite or JavaScript action's metadata file. */
const ACTION = /^action\.ya?ml$/u;

/** @hime5 fu4.kind.dependabot-file Matches the path of the Dependabot configuration file. */
const DEPENDABOT = /^\.github\/dependabot\.ya?ml$/u;

/** @hime5 fu4.kind.pre-commit-file Matches the pre-commit configuration and hooks files. */
const PRE_COMMIT = /^\.pre-commit-(?:config|hooks)\.yaml$/u;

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
