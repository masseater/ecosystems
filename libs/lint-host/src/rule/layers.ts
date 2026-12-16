import { selects } from "@r_masseater/quinvaro/glob";
import { Array as Arr, Record as Rec, pipe } from "effect";

import { mergedRules } from "./setting.ts";
import type { RuleEntry } from "./setting.ts";

/** @hime5 lint-host.layers.override */
export interface Override {
  readonly files: readonly string[];
  readonly rules: Readonly<Record<string, RuleEntry>>;
}

export const appliesTo =
  (path: string) =>
  (override: Override): boolean =>
    selects(override.files)(path);

export interface Layer<Plugin, Overriding> {
  readonly plugins?: Readonly<Record<string, Plugin>>;
  readonly rules?: Readonly<Record<string, RuleEntry>>;
  readonly ignores?: readonly string[];
  readonly overrides?: readonly Overriding[];
}

export interface Merged<Plugin, Overriding> {
  readonly plugins: Readonly<Record<string, Plugin>>;
  readonly rules: Readonly<Record<string, RuleEntry>>;
  readonly ignores: readonly string[];
  readonly overrides: readonly Overriding[];
}

export const mergedRecords = <Value>(
  records: readonly (Readonly<Record<string, Value>> | undefined)[],
): Readonly<Record<string, Value>> =>
  pipe(
    records,
    Arr.flatMap((record) => Rec.toEntries(record ?? {})),
    Rec.fromEntries,
  );

export const layersOf = <Config extends { readonly extends?: readonly Config[] }>(
  config: Config,
): readonly Omit<Config, "extends">[] => {
  const { extends: bases = [], ...own } = config;
  return [...pipe(bases, Arr.flatMap(layersOf)), own];
};

export const mergedLayers = <Plugin, Overriding>(
  layers: readonly Layer<Plugin, Overriding>[],
): Merged<Plugin, Overriding> => ({
  plugins: mergedRecords(
    pipe(
      layers,
      Arr.map((layer) => layer.plugins),
    ),
  ),
  rules: mergedRules(
    pipe(
      layers,
      Arr.map((layer) => layer.rules),
    ),
  ),
  ignores: pipe(
    layers,
    Arr.flatMap((layer) => layer.ignores ?? []),
  ),
  overrides: pipe(
    layers,
    Arr.flatMap((layer) => layer.overrides ?? []),
  ),
});
