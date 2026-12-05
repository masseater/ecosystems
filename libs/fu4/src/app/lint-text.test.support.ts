import { Effect, Option, pipe } from "effect";

import { activeRules, flattenConfig } from "#/entities/rule/index.ts";
import { kindOf, sourceOf } from "#/entities/source/index.ts";
import { ordered, runFile } from "#/features/run-rules/index.ts";
import type { Fu4Config, InputKind } from "#/shared/config/index.ts";
import { native, sourceView } from "#/shared/native/index.ts";

import { projectOf, scriptParser } from "./project.ts";

export interface LintTextInput {
  readonly root: string;
  readonly path: string;
  readonly text: string;
  readonly kind?: InputKind;
  readonly config?: Fu4Config;
}

const kindFor = (input: LintTextInput): InputKind =>
  pipe(
    Option.fromNullishOr(input.kind),
    Option.orElse(() => kindOf(input.path)),
    Option.getOrElse((): InputKind => "workflow"),
  );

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
