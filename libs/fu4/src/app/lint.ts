import { callAddon, notUtf8, traceparent } from "@masseater.dev/lint-host";
import { Array as Arr, Effect, Option, pipe } from "effect";

import { activeRules, flattenConfig, isIgnored } from "#/entities/rule/index.ts";
import { kindOf, sourceOf } from "#/entities/source/index.ts";
import { ordered, runFile } from "#/features/run-rules/index.ts";
import type { Fu4Config } from "#/shared/config/index.ts";
import { failedWith } from "#/shared/lib/errors.ts";
import { native, sourceView } from "#/shared/native/index.ts";
import type { ParsedFile } from "#/shared/native/index.ts";

import { projectOf, scriptParser } from "./project.ts";

export interface LintInput {
  readonly root: string;
  readonly files: readonly string[];
  readonly config?: Fu4Config;
}

const CONCURRENT = { concurrency: "unbounded" } as const;

const targetsOf = (config: Fu4Config, files: readonly string[]): readonly string[] =>
  pipe(
    files,
    Arr.filter((file) => Option.isSome(kindOf(file)) && !isIgnored(config)(file)),
  );

const parsedFiles = Effect.fn("fu4.parse")(function* parsedFiles(
  root: string,
  targets: readonly string[],
) {
  const parent = yield* traceparent;
  return yield* callAddon({
    addon: native,
    name: "fu4",
    files: targets.length,
    call: (loaded): readonly ParsedFile[] =>
      loaded.parsePaths(root, targets, { traceparent: Option.getOrUndefined(parent) }),
    failWith: failedWith,
  });
});

export const lint = Effect.fn("fu4.lint")(function* lint(input: LintInput) {
  const config = flattenConfig(input.config ?? {});
  const addon = yield* native;
  const parsed = yield* parsedFiles(input.root, targetsOf(config, input.files));
  const project = projectOf(input.root, addon);
  const lintOne = (file: ParsedFile): ReturnType<typeof runFile> =>
    Option.match(Option.fromUndefinedOr(file.source), {
      onNone: () => Effect.succeed([notUtf8("fu4")(file.path)]),
      onSome: (source) =>
        runFile({
          path: file.path,
          kind: Option.getOrThrow(kindOf(file.path)),
          source: sourceOf(sourceView(source)),
          rules: activeRules(config)(file.path),
          settings: config.settings ?? {},
          project,
          parseScript: scriptParser(addon),
        }),
    });
  const results = yield* Effect.forEach(parsed, lintOne, CONCURRENT);
  return ordered(Arr.flatten(results));
});
