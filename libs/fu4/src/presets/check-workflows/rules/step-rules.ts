import type { Rule } from "#/config/index.ts";

import { action } from "./action.ts";
import { shellcheck } from "./shellcheck.ts";

/** @hime5 fu4.step-rules.rules */
export const STEP_RULES: Readonly<Record<string, Rule>> = {
  action,
  shellcheck,
};
