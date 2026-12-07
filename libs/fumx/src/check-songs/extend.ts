import { layersOf, mergedLayers } from "@r_masseater/lint-host";

import type { LintConfig } from "./types.ts";

/** Resolves a config's extends chain into one config of merged plugins, rules and ignores. */
export const flattenConfig = (config: LintConfig): LintConfig => {
  const { plugins, rules, ignores } = mergedLayers(layersOf(config));
  return { plugins, rules, ignores };
};
