import { definePlugin } from "#/rule/index.ts";

import { fullHistoryCheckout } from "./full-history-checkout.ts";
import { workflowCancel } from "./workflow-cancel.ts";

export const practicesPlugin = definePlugin({
  rules: { "workflow-cancel": workflowCancel, "full-history-checkout": fullHistoryCheckout },
});
