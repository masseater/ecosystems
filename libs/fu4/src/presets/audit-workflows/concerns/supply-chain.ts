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

/** @hime5 fu4.audit-concerns.supply-chain Audits about where actions, images and tools come from: unpinned or forbidden references, typosquats and ad hoc packages. */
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
