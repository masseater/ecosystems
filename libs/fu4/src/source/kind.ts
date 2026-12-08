import { baseName } from "@r_masseater/path-kit";
import { Option, String as Str } from "effect";

import type { InputKind } from "#/config/index.ts";

/** @hime5 fu4.kind.workflows-directory */
const WORKFLOWS = ".github/workflows/";

/** @hime5 fu4.kind.yaml-extension */
const YAML = /\.ya?ml$/u;

/** @hime5 fu4.kind.action-file */
const ACTION = /^action\.ya?ml$/u;

/** @hime5 fu4.kind.dependabot-file */
const DEPENDABOT = /^\.github\/dependabot\.ya?ml$/u;

/** @hime5 fu4.kind.pre-commit-file */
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
