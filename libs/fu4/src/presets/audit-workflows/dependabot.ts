import { Array as Arr, pipe } from "effect";

import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import type { DependabotInput } from "#/presets/audit-workflows/input-model.ts";

import { annotated, rootLocation, withKeys } from "./location.ts";

/** @hime5 fu4.dependabot.update-view */
export interface UpdateView {
  readonly index: number;
  readonly input: DependabotInput;
}

export const updatesOf = (input: DependabotInput): readonly UpdateView[] =>
  pipe(
    input.model.updates,
    Arr.map((_update, index) => ({ index, input })),
  );

export const updateLocation = (update: UpdateView): SymbolicLocation =>
  annotated("this update rule")(withKeys("updates", update.index)(rootLocation("this config")));

export const updateLocationWithGrip = (update: UpdateView): SymbolicLocation =>
  annotated("this ecosystem")(withKeys("package-ecosystem")(updateLocation(update)));
