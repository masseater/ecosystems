import type { Rule } from "#/config/index.ts";

import { action } from "./action.ts";
import { shellcheck } from "./shellcheck.ts";

/** @hime5 fu4.step-rules.rules Checks applied to each step, covering the actions it uses and its shell scripts, keyed by rule id. */
export const STEP_RULES: Readonly<Record<string, Rule>> = {
  action,
  shellcheck,
};
