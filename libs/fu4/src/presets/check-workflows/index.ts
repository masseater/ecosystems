import { definePlugin } from "#/rule/index.ts";

import {
  expression,
  JOB_RULES,
  STEP_RULES,
  syntaxCheck,
  TRIGGER_RULES,
  WORKFLOW_RULES,
} from "./rules/index.ts";

/**
 * Plugin holding the actionlint-compatible checks of workflow syntax, triggers, jobs, steps and
 * expressions.
 * @hime5 fu4.check-workflows.actionlint-plugin
 */
export const actionlintPlugin = definePlugin({
  rules: {
    "syntax-check": syntaxCheck,
    ...WORKFLOW_RULES,
    ...TRIGGER_RULES,
    ...JOB_RULES,
    ...STEP_RULES,
    expression,
  },
});
export { actionOf, runOf } from "./step.ts";
export { NOOP, workflowRule } from "./workflow-rule.ts";
export type { Fail, Visitor, WorkflowRule } from "./workflow-rule.ts";
