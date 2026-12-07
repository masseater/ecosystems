import { Option } from "effect";

import { checkLocal } from "#/presets/check-workflows/action-local.ts";
import type { LocalActionEnv } from "#/presets/check-workflows/action-local.ts";
import { checkDocker, checkRepo, isDocker } from "#/presets/check-workflows/action-remote.ts";
import { actionOf } from "#/presets/check-workflows/step.ts";
import { NOOP, workflowRule } from "#/presets/check-workflows/workflow-rule.ts";
import type { Visitor } from "#/presets/check-workflows/workflow-rule.ts";
import { isSelfReferenceWithRef, localPath, selfReferenceError } from "#/presets/uses/index.ts";
import { containsExpression } from "#/presets/workflow/index.ts";
import type { ExecAction } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

/**
 * Checks one uses reference by its form: self references with a ref, local actions, Docker images
 * or repository actions.
 */
const checkUses = (env: LocalActionEnv, uses: Text, exec: ExecAction): void => {
  const spec = uses.value;
  if (isSelfReferenceWithRef(spec)) {
    env.fail(uses, selfReferenceError(spec));
  } else if (Option.isSome(localPath(spec))) {
    checkLocal(env)(uses, exec);
  } else if (isDocker(spec)) {
    checkDocker({ fail: env.fail, uses });
  } else {
    checkRepo({ fail: env.fail, uses })(exec);
  }
};

/**
 * Reads the uses value of a step, skipping values built from expressions that cannot be checked
 * statically.
 */
const usesOf = (exec: ExecAction): Option.Option<Text> =>
  Option.filter(Option.fromNullishOr(exec.uses), (found) => !containsExpression(found.value));

/**
 * Actionlint check that reports malformed uses, unknown action inputs and invalid local action
 * metadata.
 * @hime5 fu4.check-action.rule
 */
export const action = workflowRule({
  description: "Reports malformed uses, unknown action inputs and invalid local action metadata",
  docs: "https://github.com/rhysd/actionlint/blob/main/docs/checks.md#check-popular-action-inputs",
  visitor: (fail, context): Visitor => ({
    ...NOOP,
    step: (step): void => {
      for (const exec of Option.toArray(actionOf(step))) {
        for (const uses of Option.toArray(usesOf(exec))) {
          checkUses({ fail, project: context.project }, uses, exec);
        }
      }
    },
  }),
});
