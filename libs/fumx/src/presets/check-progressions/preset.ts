import { definePlugin } from "#/check-songs/index.ts";
import type { LintConfig, Plugin } from "#/check-songs/index.ts";

import { namedProgression } from "./named.ts";

/**
 * Lint plugin holding the rule that names chord progressions in a song.
 * @hime5 fumx.preset.progressions-plugin
 */
export const progressionsPlugin: Plugin = definePlugin({
  rules: { named: namedProgression },
});

/** Lint config that turns on the named progression rule as a warning. */
export const progressions = (): LintConfig => ({
  plugins: { progressions: progressionsPlugin },
  rules: { "progressions/named": "warn" },
});
