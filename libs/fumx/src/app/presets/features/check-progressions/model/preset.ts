import { definePlugin } from "#/features/check-songs/index.ts";
import type { LintConfig, Plugin } from "#/features/check-songs/index.ts";

import { namedProgression } from "./named.ts";

export const progressionsPlugin: Plugin = definePlugin({
  rules: { named: namedProgression },
});

export const progressions = (): LintConfig => ({
  plugins: { progressions: progressionsPlugin },
  rules: { "progressions/named": "warn" },
});
