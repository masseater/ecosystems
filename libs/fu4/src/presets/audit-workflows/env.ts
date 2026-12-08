import { Option, String as Str } from "effect";

import type { EnvValue } from "#/presets/audit-workflows/common-model.ts";

/** @hime5 fu4.env.toolkit-true-spellings Spellings that the Actions toolkit reads as true in an environment variable. */
const TRUE = new Set(["true", "True", "TRUE"]);

/** @hime5 fu4.env.toolkit-false-spellings Spellings that the Actions toolkit reads as false in an environment variable. */
const FALSE = new Set(["false", "False", "FALSE"]);

export const csharpBool = (value: EnvValue): boolean => {
  if (value.type === "boolean") {
    return value.value;
  }
  return value.type === "string" && Str.toLowerCase(Str.trim(value.value)) === "true";
};

export const toolkitBool = (value: EnvValue): Option.Option<boolean> => {
  if (value.type === "boolean") {
    return Option.some(value.value);
  }
  if (value.type !== "string") {
    return Option.none();
  }
  const trimmed = Str.trim(value.value);
  if (TRUE.has(trimmed)) {
    return Option.some(true);
  }
  if (FALSE.has(trimmed)) {
    return Option.some(false);
  }
  return Option.none();
};
