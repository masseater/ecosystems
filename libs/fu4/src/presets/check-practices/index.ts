import { definePlugin } from "#/rule/index.ts";

import { fullHistoryCheckout } from "./full-history-checkout.ts";
import { workflowCancel } from "./workflow-cancel.ts";

/** @hime5 fu4.check-practices.practices-plugin Lint plugin with the workflow practice rules: cancelling superseded runs and avoiding full-history checkouts. */
export const practicesPlugin = definePlugin({
  rules: { "workflow-cancel": workflowCancel, "full-history-checkout": fullHistoryCheckout },
});
