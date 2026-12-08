import { expect, it } from "@effect/vitest";
import { formatDiagnostic as format } from "@r_masseater/lint-host";
import { Array as Arr, Effect, pipe } from "effect";

import type { LintConfig } from "#/check-songs/index.ts";
import { lintText } from "#/run-lint.ts";

import { styleRules } from "./presets/index.ts";
import type { StyleRules } from "./presets/index.ts";

/**
 * Path the mix song is linted as.
 * @hime5 fumx.test.mix.path
 */
const PATH = "/song.fumx";

/**
 * Song with a panned pad, a send and a volume move before a section change.
 * @hime5 fumx.test.mix.song
 */
const SONG = `song "mix"

instrument keys sample "keys.flac" root C4

bus verb
track pad instrument keys role harmony volume -6dB pan -50% send verb +30%
track bass instrument keys role bass

bar meter 4/4 tempo 100bpm section verse {
  pad: [C3 E3 G3] 1/1
  automate pad.volume -6dB -> -12dB over 1bar
}
bar section chorus {
  pad: [F3 A3 C4] 1/1
}
`;

/**
 * Mixing habits of a style, some to keep and one being fixed.
 * @hime5 fumx.test.mix.style-rules
 */
const RULES: StyleRules = {
  name: "test style",
  habits: [
    { habit: { type: "pan", track: "pad", pan: -0.5 }, kind: "keep", aim: "wide pads" },
    { habit: { type: "pan", track: "pad", pan: 0 }, kind: "keep", aim: "centered pads" },
    {
      habit: { type: "move", track: "pad", parameter: "volume", direction: "down", edge: "before" },
      kind: "fix",
      aim: "build-ups",
    },
  ],
};

/**
 * Lint config built from the style's habits under a plugin name.
 * @hime5 fumx.test.mix.mix-config
 */
const MIX: LintConfig = styleRules({ plugin: "mine", rules: RULES });

it.effect("mix rules check placement and the moves around a section change", () =>
  Effect.gen(function* mixed() {
    const found = yield* pipe(
      lintText({ path: PATH, text: SONG, config: MIX }),
      Effect.map(Arr.map(format)),
    );

    expect(found).toStrictEqual([
      "/song.fumx:10:9 warn mine/keep test style keeps pad pan 0% here [centered pads]",
      "/song.fumx:14:9 error mine/fix pad volume ↓ before section is a habit test style is fixing [build-ups]",
    ]);
  }),
);
