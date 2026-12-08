import { Array as Arr, pipe } from "effect";

import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import type { DependabotInput } from "#/presets/audit-workflows/input-model.ts";

import { annotated, rootLocation, withKeys } from "./location.ts";

/** One entry of a Dependabot config's updates list, with the config it belongs to. */
export interface UpdateView {
  readonly index: number;
  readonly input: DependabotInput;
}

/** Every update entry of a Dependabot config. */
export const updatesOf = (input: DependabotInput): readonly UpdateView[] =>
  pipe(
    input.model.updates,
    Arr.map((_update, index) => ({ index, input })),
  );

/** Where an update entry sits in the config, for findings about it. */
export const updateLocation = (update: UpdateView): SymbolicLocation =>
  annotated("this update rule")(withKeys("updates", update.index)(rootLocation("this config")));

/** Where an update entry's ecosystem key sits, so a finding points at a concrete line. */
export const updateLocationWithGrip = (update: UpdateView): SymbolicLocation =>
  annotated("this ecosystem")(withKeys("package-ecosystem")(updateLocation(update)));
