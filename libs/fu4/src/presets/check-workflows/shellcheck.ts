import { Array as Arr, Option, String as Str, pipe } from "effect";

import { CODES, messageOf } from "#/presets/shell/index.ts";
import type { Finding } from "#/presets/shell/index.ts";
import type { ExecRun, Job, Defaults } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

/**
 * Matches a workflow expression inside a run script, which must be hidden before shellcheck reads
 * the script.
 * @hime5 fu4.shellcheck.expression
 */
const EXPRESSION = /\$\{\{[\s\S]*?\}\}/gu;

/**
 * Shells whose scripts are checked with shellcheck.
 * @hime5 fu4.shellcheck.checked-shells
 */
const CHECKED = new Set(["bash", "sh"]);

/**
 * Encodes text as UTF-8 to measure an expression in bytes.
 * @hime5 fu4.shellcheck.encoder
 */
const encoder = new TextEncoder();

/**
 * Underscores as long in bytes as a hidden expression, so finding positions in the script stay the
 * same.
 */
const masked = (found: string): string => Str.repeat(encoder.encode(found).length)("_");

/**
 * Replaces each workflow expression in a run script with underscores so shellcheck neither misreads
 * it nor shifts positions.
 */
export const sanitize = (script: string): string => {
  let out = script;
  for (const [found] of Str.matchAll(EXPRESSION)(script)) {
    out = Str.replace(found, masked(found))(out);
  }
  return out;
};

/** Tells whether a run step's shell is bash or sh, the shells shellcheck understands. */
export const isChecked = (shell: string): boolean =>
  CHECKED.has(shell) || Str.startsWith("bash ")(shell) || Str.startsWith("sh ")(shell);

/** Shell set under defaults.run of a workflow or job, when one is set. */
export const defaultShell = (defaults: Defaults | undefined): Option.Option<Text> =>
  pipe(
    Option.fromNullishOr(defaults),
    Option.flatMap((found) => Option.fromNullishOr(found.run)),
    Option.flatMap((run) => Option.fromNullishOr(run.shell)),
  );

/** Name of the default shell set under defaults.run, when one is set. */
export const shellOf = (defaults: Defaults | undefined): Option.Option<string> =>
  Option.map(defaultShell(defaults), (shell) => shell.value);

/** Tells whether a runner label names a Windows machine. */
const isWindows = (label: string): boolean => {
  const lower = Str.toLowerCase(label);
  return lower === "windows" || Str.startsWith("windows-")(lower);
};

/** Shell a job gets from its runner alone: PowerShell on Windows runners, otherwise none. */
export const runnerShell = (job: Job): Option.Option<string> => {
  const windows = pipe(
    Option.fromNullishOr(job.runsOn),
    Option.exists((runner) =>
      pipe(
        runner.labels,
        Arr.some((label) => isWindows(label.value)),
      ),
    ),
  );
  return pipe(
    Option.some("pwsh"),
    Option.filter(() => windows),
  );
};

/** Default shells a step can inherit, from the workflow, its job and its runner. */
export interface Shells {
  workflow: Option.Option<string>;
  job: Option.Option<string>;
  runner: Option.Option<string>;
}

/**
 * Shell a run step actually uses, taking its own shell first, then the job, workflow and runner
 * defaults, then bash.
 */
export const stepShell =
  (shells: Readonly<Shells>) =>
  (run: ExecRun): string =>
    pipe(
      Option.fromNullishOr(run.shell),
      Option.map((found) => found.value),
      Option.orElse(() => shells.job),
      Option.orElse(() => shells.workflow),
      Option.orElse(() => shells.runner),
      Option.getOrElse(() => "bash"),
    );

/** Message for a shellcheck finding in a run script, in the format actionlint prints. */
export const shown = (finding: Finding): string => {
  const code = CODES[finding.code];
  return `shellcheck reported issue in this script: SC${String(code.number)}:${code.level}:${String(finding.line)}:${String(finding.column)}: ${messageOf(finding)}`;
};
