import { expect, it } from "@effect/vitest";
import { formatDiagnostic as format } from "@r_masseater/lint-host";
import { Array as Arr, Effect, Record as Rec, pipe } from "effect";

import type { LintConfig } from "#/check-songs/index.ts";
import type { LintError } from "#/errors.ts";
import { lintText } from "#/run-lint.ts";

import { bach, progressions, styleRules, stylePluginOf } from "./presets/index.ts";
import type { StyleRules, StyleTable } from "./presets/index.ts";

/**
 * Made-up file name the style tests lint their songs under, which appears in every formatted
 * finding.
 * @hime5 fumx.test.presets-style.path
 */
const PATH = "/song.fumx";

/**
 * Builds a one-section song whose pad plays each given chord for a whole bar, so a test states only
 * its progression.
 */
const song = (chords: readonly string[]): string => `song "test"

instrument keys sample "keys.flac" root C4

track pad instrument keys role harmony
track bass instrument keys role bass

bar meter 4/4 tempo 100bpm section verse {
${pipe(
  chords,
  Arr.map((chord) => `  pad: [${chord}] 1/1`),
  Arr.join("\n}\nbar {\n"),
)}
}
`;

/**
 * Lints a song with a config and keeps only the finding messages, for tests that compare what was
 * said.
 */
const messagesOf = (
  text: string,
  config: LintConfig,
): Effect.Effect<readonly string[], LintError> =>
  pipe(
    lintText({ path: PATH, text, config }),
    Effect.map(Arr.map((diagnostic) => diagnostic.message)),
  );

/**
 * Song whose chords run through the IV-V-IIIm-VIm royal road progression and into a Komuro
 * progression, so the progression preset names both.
 * @hime5 fumx.test.presets-style.oudou
 */
const OUDOU = song([
  "F3 A3 C4",
  "G3 B3 D4",
  "E3 G3 B3",
  "A3 C4 E4",
  "F3 A3 C4",
  "G3 B3 D4",
  "C3 E3 G3",
]);

/**
 * Song that plays the Just the Two of Us progression with seventh chords, which the progression
 * preset must recognize.
 * @hime5 fumx.test.presets-style.marusa
 */
const MARUSA = song(["F3 A3 C4 E4", "E3 G#3 B3 D4", "A3 C4 E4 G4", "D3 F3 A3 C4", "C3 E3 G3"]);

it.effect("progressions names the progressions a song uses", () =>
  Effect.gen(function* named() {
    const oudou = yield* messagesOf(OUDOU, progressions());
    const marusa = yield* messagesOf(MARUSA, progressions());

    expect(oudou).toStrictEqual([
      "王道進行 (IV–V–IIIm–VIm) starts in bar 1",
      "小室進行 (VIm–IV–V–I) starts in bar 4",
    ]);
    expect(marusa).toStrictEqual([
      "丸サ進行 (Just the Two of Us) (IVM7–III7–VIm7) starts in bar 1",
    ]);
  }),
);

/**
 * Count of the common I to IV move in the test style table, making it ninety percent of moves from
 * I.
 * @hime5 fumx.test.presets-style.usual-count
 */
const USUAL = 9;

/**
 * Count of the uncommon I to V move in the test style table, making it ten percent and so worth a
 * warning.
 * @hime5 fumx.test.presets-style.rare-count
 */
const RARE = 1;

/**
 * Count of the move to IV after a V-I cadence, giving the table a context longer than one chord.
 * @hime5 fumx.test.presets-style.after-cadence-count
 */
const AFTER_CADENCE = 2;

/**
 * Small hand-written style table of chord moves and their counts, so the rare-transition rule can
 * be checked without a real corpus.
 * @hime5 fumx.test.presets-style.table
 */
const TABLE: StyleTable = {
  name: "test style",
  source: "test",
  order: 1,
  transitions: Rec.fromEntries([
    [
      "I",
      Rec.fromEntries([
        ["IV", USUAL],
        ["V", RARE],
      ]),
    ],
    ["V I", { IV: AFTER_CADENCE }],
  ]),
};

/**
 * Lint config that runs the rare-transition rule of the test style table with thresholds the test
 * song crosses.
 * @hime5 fumx.test.presets-style.style-config
 */
const STYLE: LintConfig = {
  plugins: { style: stylePluginOf(TABLE) },
  rules: { "style/rare-transition": ["warn", { share: 0.2, seen: 5 }] },
};

it.effect(
  "a style table flags a change the style rarely makes and names what it does instead",
  () =>
    Effect.gen(function* rare() {
      const text = song(["C3 E3 G3", "G3 B3 D4", "C3 E3 G3", "F3 A3 C4"]);
      const found = yield* pipe(
        lintText({ path: PATH, text, config: STYLE }),
        Effect.map(Arr.map(format)),
      );

      expect(found).toStrictEqual([
        "/song.fumx:12:9 warn style/rare-transition I → V is rare in test style (10%) [test style usually goes to IV (90%), V (10%)]",
      ]);
    }),
);

it.effect("bach leaves a plain cadence alone", () =>
  Effect.gen(function* cadence() {
    const found = yield* messagesOf(song(["C3 E3 G3", "F3 A3 C4", "G3 B3 D4", "C3 E3 G3"]), bach());

    expect(found).toStrictEqual([]);
  }),
);

/**
 * Style habits to keep, fix and suggest, used to check that each kind of habit is reported as
 * intended.
 * @hime5 fumx.test.presets-style.rules
 */
const RULES: StyleRules = {
  name: "test style",
  habits: [
    {
      habit: { type: "chord", context: "I", next: "IV" },
      kind: "keep",
      aim: "softer turns",
      reason: "warm",
    },
    { habit: { type: "chord", context: "IV", next: "V" }, kind: "fix", aim: "fewer cadences" },
    {
      habit: { type: "chord", context: "V", next: "VIm" },
      kind: "suggest",
      aim: "deceptive turns",
    },
  ],
};

/**
 * Lint config built from the test habits under a plugin named mine, as a user would write their own
 * style rules.
 * @hime5 fumx.test.presets-style.habits-config
 */
const HABITS: LintConfig = styleRules({ plugin: "mine", rules: RULES });

it.effect("style rules flag a kept habit the song skips and name the aim", () =>
  Effect.gen(function* kept() {
    const text = song(["C3 E3 G3", "F3 A3 C4", "C3 E3 G3", "G3 B3 D4", "C3 E3 G3"]);
    const found = yield* pipe(
      lintText({ path: PATH, text, config: HABITS }),
      Effect.map(Arr.map(format)),
    );

    expect(found).toStrictEqual([
      "/song.fumx:18:9 warn mine/keep test style keeps I → IV here [softer turns: warm]",
      "/song.fumx:21:9 warn mine/suggest V → VIm would fit test style here [deceptive turns]",
    ]);
  }),
);

it.effect("style rules flag a habit being fixed and leave the kept ones alone", () =>
  Effect.gen(function* fixed() {
    const text = song(["C3 E3 G3", "F3 A3 C4", "G3 B3 D4", "A3 C4 E4"]);
    const found = yield* pipe(
      lintText({ path: PATH, text, config: HABITS }),
      Effect.map(Arr.map(format)),
    );

    expect(found).toStrictEqual([
      "/song.fumx:15:9 error mine/fix IV → V is a habit test style is fixing [fewer cadences]",
    ]);
  }),
);
