import { Effect } from "effect";

import { isPublicRegistry, ownerSettings } from "#/shared/lib/owner-settings.ts";

const REPOSITORY_ROOT = ".";
const PUBLIC_FLAGS = ["--provenance", "--access", "public"] as const;

/** @internal */
export const publishRegistry = Effect.map(
  ownerSettings(REPOSITORY_ROOT),
  ({ publishRegistry: registry }) => registry,
);

/** @internal */
export const registryFlags = (registry: string): readonly string[] => ["--registry", registry];

/** @internal */
export const publishFlags = (registry: string): readonly string[] => {
  if (isPublicRegistry(registry)) {
    return [...PUBLIC_FLAGS, ...registryFlags(registry)];
  }
  return registryFlags(registry);
};
