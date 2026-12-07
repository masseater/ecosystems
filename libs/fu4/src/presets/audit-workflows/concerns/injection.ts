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
