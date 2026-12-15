import { definePlugin } from "#/rule/index.ts";

import { defaultValue } from "./default-value.ts";
import { fullHistoryCheckout } from "./full-history-checkout.ts";
import { workflowCancel } from "./workflow-cancel.ts";

/** @hime5 fu4.check-practices.practices-plugin */
export const practicesPlugin = definePlugin({
  rules: {
    "workflow-cancel": workflowCancel,
    "full-history-checkout": fullHistoryCheckout,
    "default-value": defaultValue,
  },
});
