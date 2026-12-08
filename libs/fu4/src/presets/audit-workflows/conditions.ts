import { Option } from "effect";

import type { If } from "#/presets/audit-workflows/common-model.ts";
import { consteval } from "#/presets/expression-tree/index.ts";

import { parseBare } from "./expressions.ts";

/** Tells whether a condition can be proven false without running the workflow. */
export const isStaticallyFalse = (condition: If): boolean => {
  if (condition.type === "bool") {
    return !condition.value;
  }
  return parseBare(condition.raw).pipe(
    Option.flatMap((spanned) => consteval(spanned.expr)),
    Option.exists((value) => value.type === "boolean" && !value.value),
  );
};

/** Tells whether a step or job may run, treating a missing condition as always true. */
export const keepsRunning = (condition: Option.Option<If>): boolean =>
  !Option.exists(condition, isStaticallyFalse);
