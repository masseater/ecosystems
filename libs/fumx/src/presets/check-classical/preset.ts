import { definePlugin } from "#/check-songs/index.ts";
import type { LintConfig, Plugin } from "#/check-songs/index.ts";

import { parallelPerfects } from "./parallel-perfects.ts";
import { unresolvedDissonance } from "./unresolved-dissonance.ts";

/**
 * Rules of classical voice leading, such as parallel perfect intervals and unresolved dissonance.
 * @hime5 fumx.preset.classical-plugin
 */
export const classicalPlugin: Plugin = definePlugin({
  rules: {
    "parallel-perfects": parallelPerfects,
    "unresolved-dissonance": unresolvedDissonance,
  },
});

/** Lint config that enables the classical voice-leading rules as warnings. */
export const classical = (): LintConfig => ({
  plugins: { classical: classicalPlugin },
  rules: {
    "classical/parallel-perfects": "warn",
    "classical/unresolved-dissonance": "warn",
  },
});
