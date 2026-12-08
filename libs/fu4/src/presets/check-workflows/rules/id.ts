import { Option, String as Str } from "effect";

import type { Position } from "#/config/index.ts";
import { NOOP, workflowRule } from "#/presets/check-workflows/workflow-rule.ts";
import type { Fail, Visitor } from "#/presets/check-workflows/workflow-rule.ts";
import { quote } from "#/presets/text/index.ts";
import { containsExpression } from "#/presets/workflow/index.ts";
import { describePosition } from "#/presets/yaml/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

/**
 * Shape a job or step identifier must have: a letter or underscore followed by word characters or
 * hyphens.
 * @hime5 fu4.check-id.pattern
 */
const ID = /^[A-Z_a-z][\w-]*$/u;

/** Reports a literal job or step identifier that does not match the allowed shape. */
const validate =
  (fail: Fail) =>
  (id: Text, what: string): void => {
    if (Str.isEmpty(id.value) || containsExpression(id.value) || ID.test(id.value)) {
      return;
    }
    fail(
      id,
      `invalid ${what} ID ${quote(id.value)}. ${what} ID must start with a letter or _ and contain only alphanumeric characters, -, or _`,
    );
  };

/**
 * Actionlint check that reports invalid job and step identifiers and step identifiers repeated
 * within a job.
 * @hime5 fu4.check-id.rule
 */
export const id = workflowRule({
  description: "Reports invalid job and step IDs and step IDs duplicated within a job",
  docs: "https://github.com/rhysd/actionlint/blob/main/docs/checks.md#id-naming-convention",
  visitor: (fail): Visitor => {
    const seen = new Map<string, Position>();
    return {
      ...NOOP,
      jobPre: (job): void => {
        seen.clear();
        validate(fail)(job.id, "job");
        for (const need of job.needs) {
          validate(fail)(need, "job");
        }
      },
      step: (step): void => {
        for (const stepId of Option.toArray(Option.fromNullishOr(step.id))) {
          validate(fail)(stepId, "step");
          const key = Str.toLowerCase(stepId.value);
          const previous = Option.fromNullishOr(seen.get(key));
          if (Option.isNone(previous)) {
            seen.set(key, stepId);
          } else {
            fail(
              stepId,
              `step ID ${quote(stepId.value)} duplicates. previously defined at ${describePosition(previous.value)}. step ID must be unique within a job. note that step ID is case insensitive`,
            );
          }
        }
      },
    };
  },
});
