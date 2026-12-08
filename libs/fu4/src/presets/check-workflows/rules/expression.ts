import { expressionVisitor } from "#/presets/check-workflows/expression/index.ts";
import { workflowRule } from "#/presets/check-workflows/workflow-rule.ts";
import type { Visitor } from "#/presets/check-workflows/workflow-rule.ts";

/**
 * Rule reporting type errors, undefined properties and untrusted inputs inside workflow
 * expressions, as actionlint does.
 * @hime5 fu4.expression.rule
 */
export const expression = workflowRule({
  description: "Reports type errors, undefined properties and untrusted inputs in expressions",
  docs: "https://github.com/rhysd/actionlint/blob/main/docs/checks.md#check-type-check-expression",
  visitor: (fail, context): Visitor => expressionVisitor({ fail, context }),
});
