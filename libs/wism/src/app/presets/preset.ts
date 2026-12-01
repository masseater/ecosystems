import { Array as Arr, Option, Record as Rec, pipe } from "effect";

import type { Kind } from "#/entities/kind/index.ts";
import { makeLayout } from "#/entities/layout/index.ts";
import { definePlugin, defineRule } from "#/entities/rule/index.ts";
import { checkImports, importRules } from "#/features/check-imports/index.ts";
import { checkPlacement, placementRules } from "#/features/check-placement/index.ts";
import { checkSurface, surfaceRules } from "#/features/check-public-surface/index.ts";
import type {
  GraphEdge,
  GraphUse,
  Plugin,
  Rule,
  RuleEntry,
  WismConfig,
} from "#/shared/config/index.ts";
import type { Finding } from "#/shared/lib/finding.ts";

export const STRUCTURE_PLUGIN = "structure";

const DESCRIPTIONS: Readonly<Record<string, string>> = {
  ...placementRules.descriptions,
  ...importRules.descriptions,
  ...surfaceRules.descriptions,
};

const ERROR: RuleEntry = "error";

export const PRESETS = {
  fsd: [...placementRules.fsd, ...importRules.fsd],
  placement: placementRules.placement,
  links: importRules.links,
  surface: surfaceRules.surface,
} as const satisfies Readonly<Record<string, readonly string[]>>;

export type PresetName = keyof typeof PRESETS;

const ALL: readonly PresetName[] = ["fsd", "placement", "links", "surface"];

export interface StructureOptions {
  readonly kinds: readonly Kind[];
  readonly presets?: readonly PresetName[];
  readonly ignores?: readonly string[];
}

type Grouped = Readonly<Record<string, readonly Finding[]>>;

const analyze = (
  kinds: readonly Kind[],
): ((
  files: readonly string[],
  edges: readonly GraphEdge[],
  uses: readonly GraphUse[],
) => Grouped) => {
  const cache = new WeakMap<readonly string[], Grouped>();
  const compute = (
    files: readonly string[],
    edges: readonly GraphEdge[],
    uses: readonly GraphUse[],
  ): Grouped => {
    const layout = makeLayout(kinds)(files);
    const grouped = pipe(
      checkPlacement(layout),
      Arr.appendAll(checkImports(edges)(layout)),
      Arr.appendAll(checkSurface(uses)(layout)),
      Arr.groupBy(({ rule }) => rule),
    );
    cache.set(files, grouped);
    return grouped;
  };
  return (files, edges, uses) =>
    Option.getOrElse(Option.fromNullishOr(cache.get(files)), () => compute(files, edges, uses));
};

export const structurePlugin = (kinds: readonly Kind[]): Plugin => {
  const findings = analyze(kinds);
  const ruleOf = (description: string, name: string): Rule =>
    defineRule({
      meta: { description },
      check: ({ files, edges, uses, report }) => {
        for (const { path, line, column, message } of findings(files, edges, uses)[name] ?? []) {
          report({ path, line, column, message });
        }
      },
    });
  return definePlugin({ rules: pipe(DESCRIPTIONS, Rec.map(ruleOf)) });
};

const rulesOf = (presets: readonly PresetName[]): Readonly<Record<string, RuleEntry>> =>
  pipe(
    presets,
    Arr.flatMap((name): readonly string[] => PRESETS[name]),
    Arr.dedupe,
    Arr.map((rule) => [`${STRUCTURE_PLUGIN}/${rule}`, ERROR] as const),
    Rec.fromEntries,
  );

export const structure = ({ kinds, presets = ALL, ignores }: StructureOptions): WismConfig => ({
  plugins: { [STRUCTURE_PLUGIN]: structurePlugin(kinds) },
  rules: rulesOf(presets),
  ...Option.match(Option.fromNullishOr(ignores), {
    onNone: () => ({}),
    onSome: (value) => ({ ignores: value }),
  }),
});
