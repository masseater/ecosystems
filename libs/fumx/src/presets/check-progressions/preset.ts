import { definePlugin } from "#/check-songs/index.ts";
import type { LintConfig, Plugin } from "#/check-songs/index.ts";

import { namedProgression } from "./named.ts";

/** @hime5 fumx.preset.progressions-plugin Lint plugin holding the rule that names chord progressions in a song. */
export const progressionsPlugin: Plugin = definePlugin({
  rules: { named: namedProgression },
});

export const progressions = (): LintConfig => ({
  plugins: { progressions: progressionsPlugin },
  rules: { "progressions/named": "warn" },
});
