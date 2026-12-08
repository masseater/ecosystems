import { Option, Result, String as Str, pipe } from "effect";

import type { Project } from "#/config/index.ts";
import { checkReusableCall } from "#/presets/check-workflows/reusable-call.ts";
import { NOOP, workflowRule } from "#/presets/check-workflows/workflow-rule.ts";
import type { Fail, Visitor } from "#/presets/check-workflows/workflow-rule.ts";
import { quote } from "#/presets/text/index.ts";
import { isSelfReferenceWithRef, localPath, selfReferenceError } from "#/presets/uses/index.ts";
import { containsExpression, findReusable, skipReusable } from "#/presets/workflow/index.ts";
import type { WorkflowCall } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

/**
 * Separators that must appear in order in an owner/repo/path@ref reusable workflow reference.
 * @hime5 fu4.check-workflow-call.separators
 */
const SEPARATORS: readonly string[] = ["/", "/", "@"];

/**
 * Index a separator must not sit at, since the part before it would be empty.
 * @hime5 fu4.check-workflow-call.none
 */
const NONE = 0;

/**
 * Offset that skips past a matched separator.
 * @hime5 fu4.check-workflow-call.next
 */
const NEXT = 1;

/**
 * Tells whether a uses value points to a reusable workflow in the same repository without a ref.
 */
const isLocalFormat = (uses: string): boolean =>
  Option.exists(
    localPath(uses),
    (rest) =>
      Str.isNonEmpty(rest) &&
      Option.match(Str.indexOf("@")(rest), {
        onNone: () => true,
        onSome: (index) => index === NONE,
      }),
  );

/**
 * Tells whether a uses value has the owner/repo/path@ref shape of a reusable workflow in another
 * repository.
 */
const isRepoFormat = (uses: string): boolean => {
  if (Str.startsWith(".")(uses)) {
    return false;
  }
  let rest = uses;
  for (const separator of SEPARATORS) {
    const index = Str.indexOf(separator)(rest);
    if (Option.isNone(index) || index.value === NONE) {
      return false;
    }
    rest = Str.slice(index.value + NEXT)(rest);
  }
  return Str.isNonEmpty(rest);
};

/**
 * What the reusable call checks share: the failure reporter and the project holding local
 * workflows.
 */
interface Env {
  readonly fail: Fail;
  readonly project: Project;
}

/**
 * Checks a call to a local reusable workflow against the inputs and secrets the callee declares.
 */
const checkLocal = ({ fail, project }: Env, call: WorkflowCall, uses: Text): void => {
  for (const found of Option.toArray(findReusable(project)(uses.value))) {
    Result.match(found, {
      onFailure: (message) => {
        fail(uses, message);
      },
      onSuccess: (metadata) => {
        checkReusableCall({ fail, uses })(call, metadata);
      },
    });
  }
};

/**
 * Reports a uses value that matches neither reusable workflow format, skipping the local file it
 * may name.
 */
const failMalformed = ({ fail, project }: Env, uses: Text): void => {
  if (Str.startsWith("./")(uses.value)) {
    skipReusable(project)(uses.value);
  }
  fail(
    uses,
    `reusable workflow call ${quote(uses.value)} at "uses" is not following the format "owner/repo/path/to/workflow.yml@ref" nor "./path/to/workflow.yml". see https://docs.github.com/en/actions/learn-github-actions/reusing-workflows for more details`,
  );
};

/**
 * Checks a reusable workflow reference for self references with a ref, local callees and malformed
 * formats.
 */
const checkUses = (env: Env, call: WorkflowCall, uses: Text): void => {
  const { fail } = env;
  if (isSelfReferenceWithRef(uses.value)) {
    fail(uses, selfReferenceError(uses.value));
    return;
  }
  if (isLocalFormat(uses.value)) {
    checkLocal(env, call, uses);
    return;
  }
  if (isRepoFormat(uses.value)) {
    return;
  }
  failMalformed(env, uses);
};

/** The literal uses value of a reusable call, absent when it is empty or contains an expression. */
const usesOf = (call: WorkflowCall): Option.Option<Text> =>
  pipe(
    Option.fromNullishOr(call.uses),
    Option.filter((uses) => Str.isNonEmpty(uses.value) && !containsExpression(uses.value)),
  );

/**
 * Actionlint check that reports malformed reusable workflow calls and inputs or secrets the callee
 * does not declare.
 * @hime5 fu4.check-workflow-call.rule
 */
export const workflowCall = workflowRule({
  description:
    "Reports reusable workflow calls with a malformed uses or inputs and secrets that the callee does not declare",
  docs: "https://github.com/rhysd/actionlint/blob/main/docs/checks.md#check-workflow-call-syntax",
  visitor: (fail, context): Visitor => ({
    ...NOOP,
    jobPre: (job): void => {
      for (const call of Option.toArray(Option.fromNullishOr(job.workflowCall))) {
        for (const uses of Option.toArray(usesOf(call))) {
          checkUses({ fail, project: context.project }, call, uses);
        }
      }
    },
  }),
});
