import type { Rule } from "#/config/index.ts";

import { deprecatedCommands } from "./deprecated-commands.ts";
import { envVar } from "./env-var.ts";
import { glob } from "./glob.ts";
import { id } from "./id.ts";
import { ifCond } from "./if-cond.ts";
import { permissions } from "./permissions.ts";

/** @hime5 fu4.workflow-rules.rules */
export const WORKFLOW_RULES: Readonly<Record<string, Rule>> = {
  "deprecated-commands": deprecatedCommands,
  "env-var": envVar,
  glob,
  id,
  "if-cond": ifCond,
  permissions,
};
