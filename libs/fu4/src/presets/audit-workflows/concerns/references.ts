import type { Audit } from "#/presets/audit-workflows/audit.ts";
import {
  impostorCommit,
  knownVulnerableActions,
  refConfusion,
  refVersionMismatch,
  staleActionRefs,
} from "#/presets/audit-workflows/rules/index.ts";

/**
 * Audits of action refs: impostor commits, ambiguous or mismatched versions, stale refs and known
 * vulnerable actions.
 * @hime5 fu4.audit-concerns.references
 */
export const REFERENCES: readonly Audit[] = [
  impostorCommit,
  refConfusion,
  refVersionMismatch,
  staleActionRefs,
  knownVulnerableActions,
];
