import { definePlugin } from "#/check-songs/index.ts";
import type { LintConfig, Plugin } from "#/check-songs/index.ts";
import BACH_CHORALES from "#/presets/check-style/data/bach-chorales.json" with { type: "json" };
import type { StyleTable } from "#/presets/style-table.ts";

import { rareTransitionOf } from "./rare-transition.ts";

/** @hime5 fumx.preset.bach-plugin Lint plugin that flags chord transitions rare in Bach's chorales, so a song can be checked against that style. */
export const bachPlugin: Plugin = definePlugin({
  rules: { "rare-transition": rareTransitionOf(BACH_CHORALES) },
});

export const bach = (): LintConfig => ({
  plugins: { bach: bachPlugin },
  rules: { "bach/rare-transition": "warn" },
});

export const stylePluginOf = (table: StyleTable): Plugin =>
  definePlugin({ rules: { "rare-transition": rareTransitionOf(table) } });
