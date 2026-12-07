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
