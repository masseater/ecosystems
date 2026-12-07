import type { Audit } from "#/presets/audit-workflows/audit.ts";
import {
  adhocPackages,
  archivedUses,
  forbiddenUses,
  selfRepository,
  superfluousActions,
  typosquatUses,
  unpinnedImages,
  unpinnedTools,
  unpinnedUses,
} from "#/presets/audit-workflows/rules/index.ts";

export const SUPPLY_CHAIN: readonly Audit[] = [
  unpinnedUses,
  unpinnedImages,
  unpinnedTools,
  forbiddenUses,
  archivedUses,
  typosquatUses,
  superfluousActions,
  selfRepository,
  adhocPackages,
];
