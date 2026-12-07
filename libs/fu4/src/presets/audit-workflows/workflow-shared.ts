import type { EnvValue, LoE } from "#/presets/audit-workflows/common-model.ts";

import { scalarOrVector, string } from "./decode.ts";

/**
 * Literal environment with no variables, used when a workflow, job or step declares no env block.
 */
export const emptyEnv = (): LoE<ReadonlyMap<string, EnvValue>> => ({
  type: "literal",
  value: new Map(),
});

/** Decoder that accepts either one string or a list of strings from workflow YAML. */
export const strings = scalarOrVector(string);

/** Empty list used as the default when a workflow field that lists strings is absent. */
export const noStrings = (): readonly string[] => [];
