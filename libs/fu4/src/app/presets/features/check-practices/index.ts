import { definePlugin } from "#/entities/rule/index.ts";

import { fullHistoryCheckout } from "./model/full-history-checkout.ts";
import { workflowCancel } from "./model/workflow-cancel.ts";

export const practicesPlugin = definePlugin({
  rules: { "workflow-cancel": workflowCancel, "full-history-checkout": fullHistoryCheckout },
});
