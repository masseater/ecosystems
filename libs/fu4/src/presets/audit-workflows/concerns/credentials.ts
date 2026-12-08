import type { Audit } from "#/presets/audit-workflows/audit.ts";
import {
  artipacked,
  githubApp,
  hardcodedContainerCredentials,
  overprovisionedSecrets,
  secretsInherit,
  secretsOutsideEnv,
  unredactedSecrets,
  useTrustedPublishing,
} from "#/presets/audit-workflows/rules/index.ts";

/** @hime5 fu4.audit-concerns.credentials Audits about how secrets and tokens are exposed, inherited, hardcoded or overprovisioned. */
export const CREDENTIALS: readonly Audit[] = [
  artipacked,
  secretsInherit,
  secretsOutsideEnv,
  overprovisionedSecrets,
  unredactedSecrets,
  hardcodedContainerCredentials,
  githubApp,
  useTrustedPublishing,
];
