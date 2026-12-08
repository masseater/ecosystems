import { Option, Predicate, Record as Rec, pipe } from "effect";

import { servicesOf } from "#/presets/check-workflows/rules/credentials.ts";
import { NOOP, workflowRule } from "#/presets/check-workflows/workflow-rule.ts";
import type { Fail, Visitor } from "#/presets/check-workflows/workflow-rule.ts";
import { quote } from "#/presets/text/index.ts";
import { containsExpression } from "#/presets/workflow/index.ts";
import type { Container, Env } from "#/presets/workflow/index.ts";

/**
 * Characters an environment variable name may not contain: tab, space, ampersand and equals sign.
 * @hime5 fu4.check-env-var.invalid
 */
const INVALID = /[\t &=]/u;

/**
 * Reports literal environment variable names that contain forbidden characters, skipping
 * expression-built ones.
 */
const checkEnv =
  (fail: Fail) =>
  (env: Env | undefined): void => {
    const literal = pipe(
      Option.fromNullishOr(env),
      Option.filter((found) => Predicate.isUndefined(found.expression)),
    );
    for (const found of Option.toArray(literal)) {
      for (const { name } of Rec.values(found.vars)) {
        if (!containsExpression(name.value) && INVALID.test(name.value)) {
          fail(
            name,
            `environment variable name ${quote(name.value)} is invalid. '&', '=' and spaces should not be contained`,
          );
        }
      }
    }
  };

/** Checks the environment variables of a job or service container. */
const checkContainer =
  (fail: Fail) =>
  (container: Container | undefined): void => {
    for (const found of Option.toArray(Option.fromNullishOr(container))) {
      checkEnv(fail)(found.env);
    }
  };

/**
 * Actionlint check that reports environment variable names containing ampersands, equals signs or
 * spaces.
 * @hime5 fu4.check-env-var.rule
 */
export const envVar = workflowRule({
  description: "Reports environment variable names containing '&', '=' or spaces",
  docs: "https://github.com/rhysd/actionlint/blob/main/docs/checks.md#check-env-var-names",
  visitor: (fail): Visitor => ({
    ...NOOP,
    workflowPre: (workflow): void => {
      checkEnv(fail)(workflow.env);
    },
    jobPre: (job): void => {
      checkEnv(fail)(job.env);
      checkContainer(fail)(job.container);
      for (const service of servicesOf(job)) {
        checkContainer(fail)(service.container);
      }
    },
    step: (step): void => {
      checkEnv(fail)(step.env);
    },
  }),
});
