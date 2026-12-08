import { Option } from "effect";

import type { If } from "#/presets/audit-workflows/common-model.ts";
import { consteval } from "#/presets/expression-tree/index.ts";

import { parseBare } from "./expressions.ts";

export const isStaticallyFalse = (condition: If): boolean => {
  if (condition.type === "bool") {
    return !condition.value;
  }
  return parseBare(condition.raw).pipe(
    Option.flatMap((spanned) => consteval(spanned.expr)),
    Option.exists((value) => value.type === "boolean" && !value.value),
  );
};

export const keepsRunning = (condition: Option.Option<If>): boolean =>
  !Option.exists(condition, isStaticallyFalse);
