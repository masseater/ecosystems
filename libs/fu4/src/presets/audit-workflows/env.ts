import { Option, String as Str } from "effect";

import type { EnvValue } from "#/presets/audit-workflows/common-model.ts";

/**
 * Spellings that the Actions toolkit reads as true in an environment variable.
 * @hime5 fu4.env.toolkit-true-spellings
 */
const TRUE = new Set(["true", "True", "TRUE"]);

/**
 * Spellings that the Actions toolkit reads as false in an environment variable.
 * @hime5 fu4.env.toolkit-false-spellings
 */
const FALSE = new Set(["false", "False", "FALSE"]);

/**
 * Reads an environment value as the runner's C# code does, true only for a case-insensitive true.
 */
export const csharpBool = (value: EnvValue): boolean => {
  if (value.type === "boolean") {
    return value.value;
  }
  return value.type === "string" && Str.toLowerCase(Str.trim(value.value)) === "true";
};

/**
 * Reads an environment value as the Actions toolkit does, accepting only fixed spellings of true
 * and false.
 */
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
