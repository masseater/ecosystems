import { expect, it } from "@effect/vitest";
import { formatDiagnostic as format } from "@r_masseater/lint-host";
import { Array as Arr, Effect, pipe } from "effect";

import type { LintConfig } from "#/check-songs/index.ts";
import type { LintError } from "#/errors.ts";
import { lintText } from "#/run-lint.ts";

import { classical, harmony, pop, recommended } from "./index.ts";

/**
 * Made-up file name the preset tests lint their songs under, which appears in every formatted
 * finding.
 * @hime5 fumx.test.presets-index.path
 */
const PATH = "/song.fumx";

/**
 * Wraps the given bars in a song header with a lead, a pad and a bass track, so a test writes only
 * its bars.
 */
const song = (bars: string): string => `song "test"

instrument keys sample "keys.flac" root C4

track lead instrument keys role melody
track pad instrument keys role harmony
track bass instrument keys role bass

${bars}
`;

/** Lints a song with a config and keeps only the rule id of each finding. */
const rulesOf = (text: string, config: LintConfig): Effect.Effect<readonly string[], LintError> =>
  pipe(
    lintText({ path: PATH, text, config }),
    Effect.map(Arr.map((diagnostic) => diagnostic.rule)),
  );

/** Lints a song with a config and formats each finding as the one line a user would see. */
const linesOf = (text: string, config: LintConfig): Effect.Effect<readonly string[], LintError> =>
  pipe(lintText({ path: PATH, text, config }), Effect.map(Arr.map(format)));

/**
 * Two-bar song of a plain I-V progression in range and in key, which the recommended and classical
 * presets must leave alone.
 * @hime5 fumx.test.presets-index.clean-song
 */
const CLEAN = song(`bar meter 4/4 tempo 120bpm {
  lead: E4 1/4, D4 1/4, C4 1/2
  pad:  [C3 E3 G3] 1/1
  bass: C2 1/1
}
bar {
  lead: B4 1/4, A4 1/4, G4 1/2
  pad:  [D3 G3 B3] 1/1
  bass: G1 1/1
}`);

it.effect("finds nothing in a plain progression", () =>
  Effect.gen(function* clean() {
    const found = yield* linesOf(CLEAN, { extends: [recommended(), classical()] });

    expect(found).toStrictEqual([]);
  }),
);

it.effect("pop flags a note outside the key and the chord", () =>
  Effect.gen(function* outOfKey() {
    const text = song(`bar meter 4/4 tempo 120bpm {
  lead: E4 1/4, D#4 1/4, C4 1/2
  pad:  [C3 E3 G3] 1/1
  bass: C2 1/1
}`);
    const found = yield* linesOf(text, pop());

    expect(found).toStrictEqual([
      "/song.fumx:10:17 warn pop/out-of-key D#4 in lead is outside C major and the chord under it [Move it a semitone, or ignore the line if the borrowed note is intended]",
    ]);
  }),
);

it.effect("pop flags a part outside its range and a leap over an octave", () =>
  Effect.gen(function* range() {
    const text = song(`bar meter 4/4 tempo 120bpm {
  lead: C4 1/2, D6 1/2
  bass: C2 1/1
}`);
    const found = yield* rulesOf(text, pop());

    expect(found).toStrictEqual(["pop/part-range", "pop/melody-leap"]);
  }),
);

it.effect("pop takes ranges per track", () =>
  Effect.gen(function* ranges() {
    const text = song(`bar meter 4/4 tempo 120bpm {
  lead: A4 1/1
}`);
    const found = yield* rulesOf(text, pop({ ranges: { lead: ["C3", "G4"] } }));

    expect(found).toStrictEqual(["pop/part-range"]);
  }),
);

it.effect("pop flags a sung line with no rest", () =>
  Effect.gen(function* breath() {
    const text = song(`bar meter 4/4 tempo 60bpm {
  lead: C4 1/1
}
bar {
  lead: D4 1/1
}
bar {
  lead: E4 1/1
}`);
    const found = yield* rulesOf(text, pop());

    expect(found).toStrictEqual(["pop/breath"]);
  }),
);

it.effect("pop lets each rest start a new phrase", () =>
  Effect.gen(function* rests() {
    const text = song(`bar meter 4/4 tempo 60bpm {
  lead: C4 3/4, rest 1/4
}
bar {
  lead: D4 3/4, rest 1/4
}
bar {
  lead: E4 3/4, rest 1/4
}
bar {
  lead: F4 3/4, rest 1/4
}`);
    const found = yield* rulesOf(text, pop());

    expect(found).toStrictEqual([]);
  }),
);

it.effect(
  "harmony flags clashes, low intervals, crowded low mids and chords above the melody",
  () =>
    Effect.gen(function* harmonies() {
      const text = song(`bar meter 4/4 tempo 120bpm {
  lead: C5 1/1
  pad:  [B4 D5] 1/1
}
bar {
  pad:  [C3 D3 G3 A3] 1/1
  bass: C2 1/1
}`);
      const found = yield* rulesOf(text, harmony());

      expect(Arr.dedupe(found)).toStrictEqual([
        "harmony/semitone-clash",
        "harmony/chord-above-melody",
        "harmony/crowded-low-mids",
        "harmony/low-interval-limit",
      ]);
    }),
);

it.effect("harmony flags chord voices that leap", () =>
  Effect.gen(function* leaps() {
    const text = song(`bar meter 4/4 tempo 120bpm {
  pad: [C4 E4 G4] 1/2, [A4 C#5 E5] 1/2
}`);
    const found = yield* rulesOf(text, harmony());

    expect(found).toStrictEqual(["harmony/voice-jump"]);
  }),
);

it.effect("classical flags parallel fifths and a dissonance that does not resolve", () =>
  Effect.gen(function* parallels() {
    const text = song(`bar meter 4/4 tempo 120bpm {
  lead: G4 1/2, A4 1/2
  bass: C3 1/2, D3 1/2
}
bar {
  lead: F4 1/2, G4 1/2
  bass: C3 1/1
}`);
    const found = yield* rulesOf(text, classical());

    expect(found).toStrictEqual(["classical/parallel-perfects", "classical/unresolved-dissonance"]);
  }),
);
