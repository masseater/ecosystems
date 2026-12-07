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

/**
 * Audits about where actions, images and tools come from: unpinned or forbidden references,
 * typosquats and ad hoc packages.
 * @hime5 fu4.audit-concerns.supply-chain
 */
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
