import type { Audit } from "#/presets/audit-workflows/audit.ts";
import {
  dependabotCooldown,
  dependabotExecution,
  insecureUrlScheme,
} from "#/presets/audit-workflows/rules/index.ts";

/**
 * Audits of repository configuration beside workflows, such as Dependabot settings and insecure URL
 * schemes.
 * @hime5 fu4.audit-concerns.config
 */
export const CONFIG: readonly Audit[] = [
  dependabotExecution,
  dependabotCooldown,
  insecureUrlScheme,
];
