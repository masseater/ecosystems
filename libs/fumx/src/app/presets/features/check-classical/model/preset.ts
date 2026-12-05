import { definePlugin } from "#/features/check-songs/index.ts";
import type { LintConfig, Plugin } from "#/features/check-songs/index.ts";

import { parallelPerfects } from "./parallel-perfects.ts";
import { unresolvedDissonance } from "./unresolved-dissonance.ts";

export const classicalPlugin: Plugin = definePlugin({
  rules: {
    "parallel-perfects": parallelPerfects,
    "unresolved-dissonance": unresolvedDissonance,
  },
});

export const classical = (): LintConfig => ({
  plugins: { classical: classicalPlugin },
  rules: {
    "classical/parallel-perfects": "warn",
    "classical/unresolved-dissonance": "warn",
  },
});
