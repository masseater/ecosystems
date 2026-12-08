import { Array as Arr, Option, Predicate, Record as Rec } from "effect";

import { NOOP, workflowRule } from "#/presets/check-workflows/workflow-rule.ts";
import type { Fail, Visitor } from "#/presets/check-workflows/workflow-rule.ts";
import { quote, quotes, sortedQuotes } from "#/presets/text/index.ts";
import scopes from "#/presets/upstream/permissions.json" with { type: "json" };
import type { Permissions } from "#/presets/workflow/index.ts";

/**
 * Permission scopes GitHub knows, each with the access levels it accepts, read from the upstream
 * data.
 * @hime5 fu4.check-permissions.scopes
 */
const SCOPES: Readonly<Record<string, readonly string[]>> = scopes;

/**
 * Values that set the same permission for every scope at once.
 * @hime5 fu4.check-permissions.all
 */
const ALL = new Set(["write-all", "read-all"]);

/** Reports permission scopes GitHub does not know and access levels a scope does not accept. */
const checkScopes = (fail: Fail, permissions: Permissions): void => {
  for (const scope of Rec.values(permissions.scopes)) {
    const name = scope.name.value;
    const values = Rec.get(SCOPES, name);
    if (Option.isNone(values)) {
      fail(
        scope.name,
        `unknown permission scope ${quote(name)}. all available permission scopes are ${sortedQuotes(Rec.keys(SCOPES))}`,
      );
    } else if (!Arr.contains(values.value, scope.value.value)) {
      fail(
        scope.value,
        `${quote(scope.value.value)} is invalid as permission of scope ${quote(name)}. available values are ${quotes(values.value)}`,
      );
    }
  }
};

/**
 * Checks a workflow's or job's permissions, given either as one value for all scopes or per scope.
 */
const check =
  (fail: Fail) =>
  (permissions: Permissions | undefined): void => {
    for (const found of Option.toArray(Option.fromNullishOr(permissions))) {
      if (Predicate.isUndefined(found.all)) {
        checkScopes(fail, found);
      } else if (!ALL.has(found.all.value)) {
        fail(
          found.all,
          `${quote(found.all.value)} is invalid for permission for all the scopes. available values are "read-all", "write-all" or {}`,
        );
      }
    }
  };

/**
 * Actionlint check that reports unknown permission scopes and invalid permission values.
 * @hime5 fu4.check-permissions.rule
 */
export const permissions = workflowRule({
  description: "Reports unknown permission scopes and invalid permission values",
  docs: "https://github.com/rhysd/actionlint/blob/main/docs/checks.md#permissions",
  visitor: (fail): Visitor => ({
    ...NOOP,
    workflowPre: (workflow): void => {
      check(fail)(workflow.permissions);
    },
    jobPre: (job): void => {
      check(fail)(job.permissions);
    },
  }),
});
