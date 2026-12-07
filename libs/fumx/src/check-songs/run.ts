import { present, reportedSeverity } from "@r_masseater/lint-host";
import { Array as Arr, Effect, Option, pipe } from "effect";

import { soundingsOf } from "#/analyze-song/index.ts";
import type { Sounding } from "#/analyze-song/index.ts";
import { failedWith } from "#/errors.ts";
import type { LintError } from "#/errors.ts";
import type { SourceComment } from "#/read-song/index.ts";
import type { Song } from "#/song/index.ts";

import type { ResolvedRule } from "./resolve.ts";
import { suppressionsOf } from "./suppressions.ts";
import type { Diagnostic, Report } from "./types.ts";

/** One parsed song with its path, comments and the rules to run on it. */
export interface RunInput {
  readonly path: string;
  readonly comments: readonly SourceComment[];
  readonly song: Song;
  readonly rules: readonly ResolvedRule[];
}

/** Turns a rule's report into a finding with path, rule id and severity. */
const diagnosticOf =
  (path: string, rule: ResolvedRule) =>
  (report: Report): Diagnostic => ({
    path,
    line: report.line,
    rule: rule.id,
    message: report.message,
    severity: reportedSeverity(rule.setting),
    ...present(Option.fromNullishOr(report.column), (column) => ({ column })),
    ...present(Option.fromNullishOr(report.detail), (detail) => ({ detail })),
  });

/** Runs one rule on a song under its own span and collects what it reports. */
const runOne = (
  input: RunInput,
  soundings: readonly Sounding[],
): ((rule: ResolvedRule) => Effect.Effect<readonly Diagnostic[], LintError>) =>
  Effect.fn("fumx.lint.rule")(function* run(rule: ResolvedRule) {
    yield* Effect.annotateCurrentSpan({ "fumx.lint.rule": rule.id });
    const reports: Report[] = [];
    yield* Effect.try({
      try: () => {
        rule.rule.check({
          filename: input.path,
          song: input.song,
          soundings,
          options: rule.setting.options,
          report: (report) => {
            reports.push(report);
          },
        });
      },
      catch: failedWith(`${rule.id} failed`),
    });
    return pipe(reports, Arr.map(diagnosticOf(input.path, rule)));
  });

/** Runs every rule on a song in turn and drops findings that comments suppress. */
export const runRules = Effect.fn("fumx.lint.rules")(function* runRules(input: RunInput) {
  const soundings = soundingsOf(input.song);
  const suppressed = suppressionsOf(input.comments);
  const found = yield* pipe(
    input.rules,
    Effect.forEach(runOne(input, soundings), { concurrency: 1 }),
  );
  return pipe(
    Arr.flatten(found),
    Arr.filter((diagnostic) => !suppressed(diagnostic)),
  );
});
