import { NotUtf8Error, notUtf8, sortByPosition } from "@r_masseater/lint-host";
import { Array as Arr, Effect, Result, Schema, pipe } from "effect";

import {
  flattenConfig,
  pathOf,
  readSongFile,
  resolve,
  runRules,
  unknownPlugins,
  unknownRules,
} from "#/check-songs/index.ts";
import type { Diagnostic, LintConfig, Read, ResolvedRule, SongFile } from "#/check-songs/index.ts";
import { LintError } from "#/errors.ts";
import { readSong } from "#/index.ts";
import type { SourceIssue } from "#/index.ts";

/** @hime5 fumx.run-lint.parse-rule Rule name reported for a song that cannot be read, so syntax errors show up like any other finding. */
const PARSE_RULE = "fumx/parse";

export interface LintInput {
  readonly root: string;
  readonly files: readonly string[];
  readonly read: Read;
  readonly config?: LintConfig;
}

export interface TextInput {
  readonly path: string;
  readonly text: string;
  readonly read?: Read;
  readonly config?: LintConfig;
}

const failIfAny =
  (problem: string) =>
  (names: readonly string[]): Effect.Effect<void, LintError> =>
    Arr.match(names, {
      onEmpty: () => Effect.void,
      onNonEmpty: (found) =>
        Effect.fail(LintError.make({ message: `${problem}: ${Arr.join(found, ", ")}` })),
    });

const UNKNOWN_PLUGINS = failIfAny("rules name plugins that are not configured");

const UNKNOWN_RULES = failIfAny("rules name rules that their plugins do not have");

const checkPlugins = (config: LintConfig): Effect.Effect<void, LintError> => {
  const rules = UNKNOWN_RULES(unknownRules(config));
  return UNKNOWN_PLUGINS(unknownPlugins(config)).pipe(Effect.andThen(rules));
};

const rulesOf = (
  config: LintConfig | undefined,
): Effect.Effect<readonly ResolvedRule[], LintError> => {
  const flat = flattenConfig(config ?? {});
  return checkPlugins(flat).pipe(Effect.as(resolve(flat)));
};

const parseDiagnosticsOf =
  (file: string) =>
  (issues: readonly SourceIssue[]): readonly Diagnostic[] =>
    pipe(
      issues,
      Arr.map((issue): Diagnostic => ({
        path: file,
        line: issue.line,
        column: issue.column,
        rule: PARSE_RULE,
        message: issue.message,
        severity: "error",
      })),
    );

const lintFile =
  (rules: readonly ResolvedRule[]) =>
  (song: SongFile): Effect.Effect<readonly Diagnostic[], LintError> => {
    if (song.source.status === "invalid") {
      return Effect.succeed(parseDiagnosticsOf(song.file)(song.source.issues));
    }
    return runRules({
      path: song.file,
      comments: song.source.outline.comments,
      song: song.source.song,
      rules,
    });
  };

const notFound = (path: string): Effect.Effect<string, LintError> =>
  Effect.fail(LintError.make({ message: `could not read ${path}` }));

const readerOf =
  (input: TextInput): Read =>
  (path) => {
    if (path === input.path) {
      return Effect.succeed(input.text);
    }
    return (input.read ?? notFound)(path);
  };

const lintTracked = (
  rules: readonly ResolvedRule[],
  input: LintInput,
): ((file: string) => Effect.Effect<readonly Diagnostic[], LintError>) =>
  Effect.fnUntraced(function* lintOne(
    file: string,
  ): Effect.fn.Return<readonly Diagnostic[], LintError> {
    const path = pathOf({ root: input.root, file });
    const read = yield* Effect.result(input.read(path));
    if (Result.isFailure(read) && Schema.is(NotUtf8Error)(read.failure)) {
      return [notUtf8("fumx lint")(file)];
    }
    const reader = Result.match(read, {
      onFailure: () => input.read,
      onSuccess: (text): Read => readerOf({ path, text, read: input.read }),
    });
    const source = yield* readSongFile({ root: input.root, file, read: reader });
    return yield* lintFile(rules)(source);
  });

export const lint = Effect.fn("fumx.lint.lint")(function* lint(input: LintInput) {
  const rules = yield* rulesOf(input.config);
  const found = yield* Effect.forEach(input.files, lintTracked(rules, input), {
    concurrency: "unbounded",
  });
  return sortByPosition<Diagnostic>(Arr.flatten(found));
});

export const lintText = Effect.fn("fumx.lint.lintText")(function* lintText(input: TextInput) {
  const rules = yield* rulesOf(input.config);
  const source = yield* readSong({ path: input.path, read: readerOf(input) });
  const found = yield* lintFile(rules)({ file: input.path, source });
  return sortByPosition<Diagnostic>(found);
});
