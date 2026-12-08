import { layersOf, mergedLayers, mergedRecords } from "@r_masseater/lint-host";
import { Array as Arr, pipe } from "effect";

import type { Fu4Config } from "#/config/index.ts";

/**
 * Resolves the extends chain of a config into one config, merging rules and plugin settings layer
 * by layer.
 */
export const flattenConfig = (config: Fu4Config): Fu4Config => {
  const layers = layersOf(config);
  return {
    ...mergedLayers(layers),
    settings: mergedRecords(
      pipe(
        layers,
        Arr.map((layer) => layer.settings),
      ),
    ),
  };
};
