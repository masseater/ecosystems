import { callAddon, notUtf8, traceparent } from "@masseater.dev/lint-host";
import { Array as Arr, Effect, Option, pipe } from "effect";

import { activeRules, flattenConfig, isIgnored } from "#/entities/rule/index.ts";
import { kindOf, sourceOf } from "#/entities/source/index.ts";
import { runRules } from "#/features/run-rules/index.ts";
import type { FileInput } from "#/features/run-rules/index.ts";
import type {
  Fu4Config,
  InputKind,
  Project,
  ScriptLanguage,
  Source,
} from "#/shared/config/index.ts";
import { failedWith } from "#/shared/lib/errors.ts";
import { native, sourceView } from "#/shared/native/index.ts";
import type { Native, ParsedFile } from "#/shared/native/index.ts";

export interface LintInput {
  readonly root: string;
  readonly files: readonly string[];
  readonly config?: Fu4Config;
}

export interface LintTextInput {
  readonly root: string;
  readonly path: string;
  readonly text: string;
  readonly kind?: InputKind;
  readonly config?: Fu4Config;
}

const projectOf = (root: string, addon: Native): Project => {
  const parsed = new Map<string, Option.Option<Source>>();
  const read = (file: string): Option.Option<string> =>
    Option.fromNullishOr(addon.readText(root, file));
  const parse = (file: string): Option.Option<Source> => {
    const source = pipe(
      read(file),
      Option.map((text) => sourceOf(sourceView(addon.parseText(text)))),
    );
    parsed.set(file, source);
    return source;
  };
  return {
    root,
    exists: (file) => addon.pathExists(root, file),
    read,
    parse: (file) => Option.getOrElse(Option.fromNullishOr(parsed.get(file)), () => parse(file)),
  };
};

const scriptParser =
  (addon: Native) =>
  (language: ScriptLanguage, text: string): Source =>
    sourceOf(sourceView(addon.parseScript(language, text)));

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
  const inputOf = (file: ParsedFile): Option.Option<FileInput> =>
    pipe(
      Option.fromUndefinedOr(file.source),
      Option.map((source): FileInput => ({
        path: file.path,
        kind: Option.getOrThrow(kindOf(file.path)),
        source: sourceOf(sourceView(source)),
        rules: activeRules(config)(file.path),
        settings: config.settings ?? {},
        project,
        parseScript: scriptParser(addon),
      })),
    );
  const unreadable = pipe(
    parsed,
    Arr.filter((file) => Option.isNone(Option.fromUndefinedOr(file.source))),
    Arr.map((file) => notUtf8("fu4")(file.path)),
  );
  return yield* runRules(pipe(parsed, Arr.map(inputOf), Arr.getSomes), unreadable);
});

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
  return yield* runRules([
    {
      path: input.path,
      kind: kindFor(input),
      source,
      rules: activeRules(config)(input.path),
      settings: config.settings ?? {},
      project: projectOf(input.root, addon),
      parseScript: scriptParser(addon),
    },
  ]);
});
