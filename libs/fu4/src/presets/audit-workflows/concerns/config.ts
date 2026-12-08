import type { Audit } from "#/presets/audit-workflows/audit.ts";
import {
  dependabotCooldown,
  dependabotExecution,
  insecureUrlScheme,
} from "#/presets/audit-workflows/rules/index.ts";

/** @hime5 fu4.audit-concerns.config */
export const CONFIG: readonly Audit[] = [
  dependabotExecution,
  dependabotCooldown,
  insecureUrlScheme,
];
