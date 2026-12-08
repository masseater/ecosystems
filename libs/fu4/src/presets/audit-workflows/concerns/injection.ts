import type { Audit } from "#/presets/audit-workflows/audit.ts";
import {
  botConditions,
  githubEnv,
  insecureCommands,
  obfuscation,
  templateInjection,
  unsoundCondition,
  unsoundContains,
  unsoundTernary,
} from "#/presets/audit-workflows/rules/index.ts";

/** @hime5 fu4.audit-concerns.injection Audits about code or condition injection: template expansion, GITHUB_ENV writes, insecure commands and unsound conditions. */
export const INJECTION: readonly Audit[] = [
  templateInjection,
  githubEnv,
  insecureCommands,
  obfuscation,
  unsoundCondition,
  unsoundContains,
  unsoundTernary,
  botConditions,
];
