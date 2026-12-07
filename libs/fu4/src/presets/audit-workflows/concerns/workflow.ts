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
