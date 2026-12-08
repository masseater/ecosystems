import type { Rule } from "#/config/index.ts";

import { events } from "./events.ts";
import { workflowCall } from "./workflow-call.ts";

/** @hime5 fu4.trigger-rules.rules */
export const TRIGGER_RULES: Readonly<Record<string, Rule>> = {
  events,
  "workflow-call": workflowCall,
};
