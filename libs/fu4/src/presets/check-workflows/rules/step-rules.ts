import type { Rule } from "#/config/index.ts";

import { action } from "./action.ts";
import { shellcheck } from "./shellcheck.ts";

/**
 * Checks applied to each step, covering the actions it uses and its shell scripts, keyed by rule
 * id.
 * @hime5 fu4.step-rules.rules
 */
export const STEP_RULES: Readonly<Record<string, Rule>> = {
  action,
  shellcheck,
};
