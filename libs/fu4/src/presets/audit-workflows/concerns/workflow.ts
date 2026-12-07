import type { Audit } from "#/presets/audit-workflows/audit.ts";
import {
  anonymousDefinition,
  cachePoisoning,
  concurrencyLimits,
  dangerousTriggers,
  excessivePermissions,
  misfeature,
  selfHostedRunner,
  undocumentedPermissions,
} from "#/presets/audit-workflows/rules/index.ts";

export const WORKFLOW: readonly Audit[] = [
  dangerousTriggers,
  cachePoisoning,
  selfHostedRunner,
  excessivePermissions,
  undocumentedPermissions,
  concurrencyLimits,
  anonymousDefinition,
  misfeature,
];
