import type { Audit } from "#/presets/audit-workflows/audit.ts";
import {
  dependabotCooldown,
  dependabotExecution,
  insecureUrlScheme,
} from "#/presets/audit-workflows/rules/index.ts";

/** @hime5 fu4.audit-concerns.config Audits of repository configuration beside workflows, such as Dependabot settings and insecure URL schemes. */
export const CONFIG: readonly Audit[] = [
  dependabotExecution,
  dependabotCooldown,
  insecureUrlScheme,
];
