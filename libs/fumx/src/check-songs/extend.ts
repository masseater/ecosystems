import { layersOf, mergedLayers } from "@r_masseater/lint-host";

import type { LintConfig } from "./types.ts";

export const flattenConfig = (config: LintConfig): LintConfig => {
  const { plugins, rules, ignores } = mergedLayers(layersOf(config));
  return { plugins, rules, ignores };
};
