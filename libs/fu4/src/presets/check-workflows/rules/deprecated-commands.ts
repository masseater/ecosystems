import { Array as Arr, Option, Predicate, Record as Rec, String as Str, pipe } from "effect";

import { runOf } from "#/presets/check-workflows/step.ts";
import { NOOP, workflowRule } from "#/presets/check-workflows/workflow-rule.ts";
import type { Visitor } from "#/presets/check-workflows/workflow-rule.ts";
import { quote } from "#/presets/text/index.ts";
import type { Step } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

/**
 * Matches workflow commands GitHub removed, such as set-output and add-path, inside a run script.
 * @hime5 fu4.check-deprecated-commands.command
 */
const COMMAND =
  /::(?<named>save-state|set-output|set-env)\s+name=[A-Za-z][\w-]*::\S+|::(?<path>add-path)::\S+/gu;

/**
 * Replacement environment file writes suggested for each removed named command.
 * @hime5 fu4.check-deprecated-commands.alternatives
 */
const ALTERNATIVES: Readonly<Record<string, string>> = {
  "set-output": 'echo "{name}={value}" >> $GITHUB_OUTPUT',
  "save-state": 'echo "{name}={value}" >> $GITHUB_STATE',
  "set-env": 'echo "{name}={value}" >> $GITHUB_ENV',
};

/**
 * Replacement suggested for the removed add-path command.
 * @hime5 fu4.check-deprecated-commands.path-alternative
 */
const PATH_ALTERNATIVE = 'echo "{path}" >> $GITHUB_PATH';

/** Script of a run step, or nothing for a step that uses an action. */
export const scriptOf = (step: Step): readonly Text[] =>
  pipe(
    runOf(step),
    Option.flatMap((run) => Option.fromNullishOr(run.run)),
    Option.toArray,
  );

/**
 * Actionlint check that reports workflow commands GitHub removed and suggests their replacement.
 * @hime5 fu4.check-deprecated-commands.rule
 */
export const deprecatedCommands = workflowRule({
  description: "Reports workflow commands GitHub removed, such as set-output",
  docs: "https://github.com/rhysd/actionlint/blob/main/docs/checks.md#check-deprecated-workflow-commands",
  visitor: (fail): Visitor => ({
    ...NOOP,
    step: (step): void => {
      for (const script of scriptOf(step)) {
        for (const match of Str.matchAll(COMMAND)(script.value)) {
          const command = pipe(
            Option.fromNullishOr(match.groups),
            Option.flatMap((groups) =>
              Arr.findFirst([groups["named"], groups["path"]], Predicate.isString),
            ),
            Option.getOrElse(() => ""),
          );
          const alternative = Option.getOrElse(
            Rec.get(ALTERNATIVES, command),
            () => PATH_ALTERNATIVE,
          );
          fail(
            script,
            `workflow command ${quote(command)} was deprecated. use \`${alternative}\` instead: https://docs.github.com/en/actions/using-workflows/workflow-commands-for-github-actions`,
          );
        }
      }
    },
  }),
});
