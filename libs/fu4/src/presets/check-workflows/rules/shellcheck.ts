import { Option, pipe } from "effect";

import { SCRIPT_LANGUAGE } from "#/config/index.ts";
import type { Position } from "#/config/index.ts";
import {
  isChecked,
  runnerShell,
  sanitize,
  shellOf,
  shown,
  stepShell,
} from "#/presets/check-workflows/shellcheck.ts";
import type { Shells } from "#/presets/check-workflows/shellcheck.ts";
import { runOf } from "#/presets/check-workflows/step.ts";
import { NOOP, workflowRule } from "#/presets/check-workflows/workflow-rule.ts";
import type { Visitor } from "#/presets/check-workflows/workflow-rule.ts";
import { checkShell, parseableScript } from "#/presets/shell/index.ts";
import type { Step } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

/**
 * Picks the run script of a step and its position when the step's effective shell is one shellcheck
 * understands.
 */
const checkedRun =
  (shells: Readonly<Shells>) =>
  (step: Step): Option.Option<readonly [Text, Position]> =>
    pipe(
      runOf(step),
      Option.filter((run) => isChecked(stepShell(shells)(run))),
      Option.flatMap((run) =>
        Option.all([Option.fromNullishOr(run.run), Option.fromNullishOr(run.runPosition)]),
      ),
    );

/**
 * Actionlint check that reports shellcheck findings in bash and sh run scripts.
 * @hime5 fu4.check-shellcheck.rule
 */
export const shellcheck = workflowRule({
  description: "Reports shellcheck findings in bash and sh run scripts",
  docs: "https://github.com/rhysd/actionlint/blob/main/docs/checks.md#check-shellcheck-integ",
  visitor: (fail, context): Visitor => {
    const shells: Shells = { workflow: Option.none(), job: Option.none(), runner: Option.none() };
    return {
      ...NOOP,
      workflowPre: (workflow): void => {
        shells.workflow = shellOf(workflow.defaults);
      },
      jobPre: (job): void => {
        shells.job = shellOf(job.defaults);
        shells.runner = runnerShell(job);
      },
      jobPost: (): void => {
        shells.job = Option.none();
        shells.runner = Option.none();
      },
      step: (step): void => {
        for (const [script, at] of Option.toArray(checkedRun(shells)(step))) {
          const parseable = parseableScript(sanitize(script.value));
          for (const finding of checkShell(context.parseScript(SCRIPT_LANGUAGE.bash, parseable))) {
            fail(at, shown(finding));
          }
        }
      },
    };
  },
});
