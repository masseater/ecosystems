import type { Audit } from "#/presets/audit-workflows/audit.ts";
import {
  impostorCommit,
  knownVulnerableActions,
  refConfusion,
  refVersionMismatch,
  staleActionRefs,
} from "#/presets/audit-workflows/rules/index.ts";

/** @hime5 fu4.audit-concerns.references */
export const REFERENCES: readonly Audit[] = [
  impostorCommit,
  refConfusion,
  refVersionMismatch,
  staleActionRefs,
  knownVulnerableActions,
];
