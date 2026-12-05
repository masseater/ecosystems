import { Option } from "effect";

import { consteval } from "#/app/presets/entities/expression-tree/index.ts";
import type { If } from "#/app/presets/features/audit-workflows/model/common.ts";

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
