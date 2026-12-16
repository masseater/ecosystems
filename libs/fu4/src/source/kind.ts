import { baseName } from "@r_masseater/quinvaro/path";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { InputKind } from "#/config/index.ts";

/** @hime5 fu4.kind.workflows-directory */
const WORKFLOWS = ".github/workflows/";

/** @hime5 fu4.kind.yaml-extensions */
const YAML_EXTENSIONS: readonly string[] = [".yml", ".yaml"];

/** @hime5 fu4.kind.action-files */
const ACTION_FILES = new Set(["action.yml", "action.yaml"]);

/** @hime5 fu4.kind.dependabot-files */
const DEPENDABOT_FILES = new Set([".github/dependabot.yml", ".github/dependabot.yaml"]);

/** @hime5 fu4.kind.pre-commit-files */
const PRE_COMMIT_FILES = new Set([".pre-commit-config.yaml", ".pre-commit-hooks.yaml"]);

const isYaml = (path: string): boolean =>
  pipe(
    YAML_EXTENSIONS,
    Arr.some((ext) => Str.endsWith(ext)(path)),
  );

export const kindOf = (path: string): Option.Option<InputKind> => {
  if (DEPENDABOT_FILES.has(path)) {
    return Option.some("dependabot");
  }
  if (PRE_COMMIT_FILES.has(path)) {
    return Option.some("pre-commit");
  }
  if (ACTION_FILES.has(baseName(path))) {
    return Option.some("action");
  }
  if (Str.includes(WORKFLOWS)(path) && isYaml(path)) {
    return Option.some("workflow");
  }
  return Option.none();
};
