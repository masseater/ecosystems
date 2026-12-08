import type { Audit } from "#/presets/audit-workflows/audit.ts";
import {
  anonymousDefinition,
  cachePoisoning,
  concurrencyLimits,
  dangerousCheckout,
  dangerousTriggers,
  excessivePermissions,
  misfeature,
  selfHostedRunner,
  undocumentedPermissions,
} from "#/presets/audit-workflows/rules/index.ts";

/**
 * Audits of workflow structure: dangerous triggers and checkouts, cache poisoning, permissions,
 * runners and concurrency.
 * @hime5 fu4.audit-concerns.workflow
 */
export const WORKFLOW: readonly Audit[] = [
  dangerousCheckout,
  dangerousTriggers,
  cachePoisoning,
  selfHostedRunner,
  excessivePermissions,
  undocumentedPermissions,
  concurrencyLimits,
  anonymousDefinition,
  misfeature,
];
