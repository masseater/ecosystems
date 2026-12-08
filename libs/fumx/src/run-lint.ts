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

/**
 * Rule name reported for a song that cannot be read, so syntax errors show up like any other
 * finding.
 * @hime5 fumx.run-lint.parse-rule
 */
const PARSE_RULE = "fumx/parse";

/**
 * What a lint run over song files needs: the root, the files, how to read them and the optional
 * rule config.
 */
export interface LintInput {
  readonly root: string;
  readonly files: readonly string[];
  readonly read: Read;
  readonly config?: LintConfig;
}

/**
 * A single song given as text, such as an editor buffer, with an optional reader for files it
 * includes and the rule config.
 */
export interface TextInput {
  readonly path: string;
  readonly text: string;
  readonly read?: Read;
  readonly config?: LintConfig;
}

/** Fails the run with the given problem when any names are listed, and succeeds when none are. */
const failIfAny =
  (problem: string) =>
  (names: readonly string[]): Effect.Effect<void, LintError> =>
    Arr.match(names, {
      onEmpty: () => Effect.void,
      onNonEmpty: (found) =>
        Effect.fail(LintError.make({ message: `${problem}: ${Arr.join(found, ", ")}` })),
    });

/** Fails when the rule config refers to plugins that are not configured. */
const UNKNOWN_PLUGINS = failIfAny("rules name plugins that are not configured");

/** Fails when the rule config refers to rules their plugins do not define. */
const UNKNOWN_RULES = failIfAny("rules name rules that their plugins do not have");

/** Rejects a rule config that names unknown plugins or unknown rules before any song is checked. */
const checkPlugins = (config: LintConfig): Effect.Effect<void, LintError> => {
  const rules = UNKNOWN_RULES(unknownRules(config));
  return UNKNOWN_PLUGINS(unknownPlugins(config)).pipe(Effect.andThen(rules));
};

/** Flattens and validates a lint config and resolves the rules to run. */
const rulesOf = (
  config: LintConfig | undefined,
): Effect.Effect<readonly ResolvedRule[], LintError> => {
  const flat = flattenConfig(config ?? {});
  return checkPlugins(flat).pipe(Effect.as(resolve(flat)));
};

/** Turns the syntax errors of a song into error findings against its file. */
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

/**
 * Checks one song: syntax errors when it could not be parsed, otherwise the findings of the
 * configured rules.
 */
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

/** Failure for a path the text input has no reader for. */
const notFound = (path: string): Effect.Effect<string, LintError> =>
  Effect.fail(LintError.make({ message: `could not read ${path}` }));

/**
 * Reader that serves the given text for its own path and defers other paths to the fallback reader.
 */
const readerOf =
  (input: TextInput): Read =>
  (path) => {
    if (path === input.path) {
      return Effect.succeed(input.text);
    }
    return (input.read ?? notFound)(path);
  };

/** Lints one file of a run, reporting a non-UTF-8 file as a finding instead of failing. */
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

/** Lints every given song file concurrently and returns the findings sorted by position. */
export const lint = Effect.fn("fumx.lint.lint")(function* lint(input: LintInput) {
  const rules = yield* rulesOf(input.config);
  const found = yield* Effect.forEach(input.files, lintTracked(rules, input), {
    concurrency: "unbounded",
  });
  return sortByPosition<Diagnostic>(Arr.flatten(found));
});

/** Lints one song given as text, for editors and tools that hold unsaved content. */
export const lintText = Effect.fn("fumx.lint.lintText")(function* lintText(input: TextInput) {
  const rules = yield* rulesOf(input.config);
  const source = yield* readSong({ path: input.path, read: readerOf(input) });
  const found = yield* lintFile(rules)({ file: input.path, source });
  return sortByPosition<Diagnostic>(found);
});
