import { definePlugin } from "#/check-songs/index.ts";
import type { LintConfig, Plugin } from "#/check-songs/index.ts";

import { chordAboveMelody } from "./chord-above-melody.ts";
import { crowdedLowMids } from "./crowded-low-mids.ts";
import { lowIntervalLimit } from "./low-interval-limit.ts";
import { semitoneClash } from "./semitone-clash.ts";
import { voiceJump } from "./voice-jump.ts";

/**
 * Bundles the rules that flag clashing, muddy or awkward voicings in a song so a lint config can
 * register them under one plugin name.
 * @hime5 fumx.preset.harmony-plugin
 */
export const harmonyPlugin: Plugin = definePlugin({
  rules: {
    "semitone-clash": semitoneClash,
    "low-interval-limit": lowIntervalLimit,
    "crowded-low-mids": crowdedLowMids,
    "chord-above-melody": chordAboveMelody,
    "voice-jump": voiceJump,
  },
});

/**
 * Lint config that turns on every harmony rule as a warning, for songs that should be checked for
 * voicing problems.
 */
export const harmony = (): LintConfig => ({
  plugins: { harmony: harmonyPlugin },
  rules: {
    "harmony/semitone-clash": "warn",
    "harmony/low-interval-limit": "warn",
    "harmony/crowded-low-mids": "warn",
    "harmony/chord-above-melody": "warn",
    "harmony/voice-jump": "warn",
  },
});
