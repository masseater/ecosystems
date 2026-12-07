import { definePlugin } from "#/check-songs/index.ts";
import type { LintConfig, Plugin } from "#/check-songs/index.ts";
import BACH_CHORALES from "#/presets/check-style/data/bach-chorales.json" with { type: "json" };
import type { StyleTable } from "#/presets/style-table.ts";

import { rareTransitionOf } from "./rare-transition.ts";

/**
 * Lint plugin that flags chord transitions rare in Bach's chorales, so a song can be checked
 * against that style.
 * @hime5 fumx.preset.bach-plugin
 */
export const bachPlugin: Plugin = definePlugin({
  rules: { "rare-transition": rareTransitionOf(BACH_CHORALES) },
});

/** Lint config that warns on chord transitions Bach's chorales seldom use. */
export const bach = (): LintConfig => ({
  plugins: { bach: bachPlugin },
  rules: { "bach/rare-transition": "warn" },
});

/**
 * Builds a plugin that flags transitions rare in a given style table, for checking against a style
 * other than Bach.
 */
export const stylePluginOf = (table: StyleTable): Plugin =>
  definePlugin({ rules: { "rare-transition": rareTransitionOf(table) } });
