import { Array as Arr, Option, String as Str, pipe } from "effect";
import { Note as TonalNote } from "tonal";

import type { Bar, Note, Song } from "#/song/index.ts";
import { TICKS_PER_WHOLE } from "#/ticks.ts";

/**
 * Offset from a zero-based position to the one-based bar number.
 * @hime5 fumx.test.analysis.first-bar
 */
const FIRST = 1;

/**
 * Zero filled into note fields the analysis ignores.
 * @hime5 fumx.test.analysis.none
 */
const NONE = 0;

/**
 * Full velocity and gate given to every fixture note.
 * @hime5 fumx.test.analysis.full
 */
const FULL = 1;

/**
 * Four-four meter of every fixture bar.
 * @hime5 fumx.test.analysis.beats
 */
const BEATS = 4;

/**
 * Tempo of every fixture bar.
 * @hime5 fumx.test.analysis.bpm
 */
const BPM = 120;

/** One fixture bar written as a bass pitch and the space-separated pitches of the keys chord. */
export interface BarSpec {
  readonly bass: string;
  readonly keys: string;
}

/** Builds a whole-note bar in four-four at a fixed tempo at a position in the fixture. */
const barOf = (index: number): Bar => ({
  index: index + FIRST,
  start: index * TICKS_PER_WHOLE,
  length: TICKS_PER_WHOLE,
  meter: { numerator: BEATS, denominator: BEATS, groups: [] },
  tempo: { bpm: BPM, ramp: Option.none() },
  tempoSteps: [],
  section: Option.none(),
  mark: Option.none(),
});

/** Turns space-separated pitches into notes that fill the whole bar on one track. */
const notesOf =
  (track: string, bar: Bar) =>
  (pitches: string): readonly Note[] =>
    pipe(
      Str.split(" ")(pitches),
      Arr.map((pitch) => ({
        spelling: pitch,
        midi: TonalNote.midi(pitch) ?? NONE,
      })),
      Arr.map(({ spelling, midi }) => ({
        track,
        line: NONE,
        sourceLine: NONE,
        sourceColumn: NONE,
        bar: bar.index,
        offset: NONE,
        start: bar.start,
        length: bar.length,
        nudgeMilliseconds: NONE,
        nudgeSeconds: NONE,
        midi,
        spelling,
        cents: NONE,
        velocity: FULL,
        releaseVelocity: Option.none(),
        gate: FULL,
        articulation: Option.none(),
        lyric: Option.none(),
        bend: [],
        params: [],
        args: [],
      })),
    );

/**
 * Builds a minimal song with a bass and a harmony track from bar specs, for tests of the analysis.
 */
export const songOf = (specs: readonly BarSpec[]): Song => {
  const bars = pipe(
    specs,
    Arr.map((_spec, index) => barOf(index)),
  );
  return {
    title: "fixture",
    groove: Option.none(),
    samples: [],
    kits: [],
    instruments: [],
    plugins: [],
    buses: [],
    tracks: pipe(
      [
        ["bass", "bass"],
        ["keys", "harmony"],
      ] as const,
      Arr.map(([name, role]) => ({
        name,
        source: { kind: "audio" as const },
        into: Option.none(),
        mono: false,
        role: Option.some(role),
        mixer: { volumeDecibels: 0, pan: 0, muted: false },
        fx: [],
        sends: [],
      })),
    ),
    ducks: [],
    master: [],
    mix: Option.none(),
    tailSeconds: Option.none(),
    bars,
    notes: pipe(
      Arr.zip(bars, specs),
      Arr.flatMap(([bar, spec]) =>
        Arr.appendAll(notesOf("bass", bar)(spec.bass), notesOf("keys", bar)(spec.keys)),
      ),
    ),
    hits: [],
    slices: [],
    edits: [],
    automations: [],
    controls: [],
  };
};

/**
 * A ii-V-I progression in C major ending on a held tonic, for checking chord and key detection.
 * @hime5 fumx.test.analysis.two-five-one
 */
export const twoFiveOne = songOf([
  { bass: "D2", keys: "F3 A3 C4" },
  { bass: "G2", keys: "F3 B3 D4" },
  { bass: "C2", keys: "E3 G3 B3" },
  { bass: "C2", keys: "E3 G3 B3" },
]);
