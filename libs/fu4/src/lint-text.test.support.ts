import { Effect, Option, pipe } from "effect";

import type { Fu4Config, InputKind } from "#/config/index.ts";
import { native, sourceView } from "#/native/index.ts";
import { activeRules, flattenConfig } from "#/rule/index.ts";
import { ordered, runFile } from "#/run-rules/index.ts";
import { kindOf, sourceOf } from "#/source/index.ts";

import { projectOf, scriptParser } from "./project.ts";

export { INPUT_KIND } from "#/config/index.ts";

/**
 * What a test lints: YAML text at a path under a project root, with an optional input kind and
 * config.
 */
export interface LintTextInput {
  readonly root: string;
  readonly path: string;
  readonly text: string;
  readonly kind?: InputKind;
  readonly config?: Fu4Config;
}

/**
 * Picks the input kind a test asked for, falling back to the one the path implies and then to a
 * workflow.
 */
const kindFor = (input: LintTextInput): InputKind =>
  pipe(
    Option.fromNullishOr(input.kind),
    Option.orElse(() => kindOf(input.path)),
    Option.getOrElse((): InputKind => "workflow"),
  );

/**
 * Lints YAML text in memory with the native parser and the active rules, so tests can check
 * findings without writing files.
 */
export const lintText = Effect.fn("fu4.lintText")(function* lintText(input: LintTextInput) {
  const config = flattenConfig(input.config ?? {});
  const addon = yield* native;
  const source = sourceOf(sourceView(addon.parseText(input.text)));
  const results = yield* runFile({
    path: input.path,
    kind: kindFor(input),
    source,
    rules: activeRules(config)(input.path),
    settings: config.settings ?? {},
    project: projectOf(input.root, addon),
    parseScript: scriptParser(addon),
  });
  return ordered(results);
});
