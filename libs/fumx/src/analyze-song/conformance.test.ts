import { Array as Arr, Option, String as Str, pipe } from "effect";
import { Note as TonalNote } from "tonal";
import { describe, expect, it } from "vite-plus/test";

import type { Bar, Note, Song } from "#/song/index.ts";
import { TICKS_PER_WHOLE } from "#/ticks.ts";

import { analyze } from "./analysis.ts";

/** @hime5 fumx.test.conformance.first-bar */
const FIRST = 1;

/** @hime5 fumx.test.conformance.none */
const NONE = 0;

/** @hime5 fumx.test.conformance.full */
const FULL = 1;

/** @hime5 fumx.test.conformance.beats */
const BEATS = 4;

/** @hime5 fumx.test.conformance.bpm */
const BPM = 120;

/** @hime5 fumx.test.conformance.bar-spec */
interface BarSpec {
  readonly bass: string;
  readonly keys: string;
}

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

const songOf = (specs: readonly BarSpec[]): Song => {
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

const symbolsOf = (bars: readonly BarSpec[]): readonly string[] =>
  pipe(
    analyze(songOf(bars)).chords,
    Arr.map((chord) => chord.symbol),
  );

const keyOf = (bars: readonly BarSpec[]): string =>
  pipe(
    analyze(songOf(bars)).key,
    Option.map((found) => `${found.tonic} ${found.mode}`),
    Option.getOrElse(() => "none"),
  );

/** @hime5 fumx.test.conformance.chords */
const CHORDS: readonly (readonly [string, BarSpec, string])[] = [
  ["a major triad", { bass: "C2", keys: "E3 G3" }, "CM"],
  ["a major triad in first inversion", { bass: "E2", keys: "G3 C4" }, "CM/E"],
  ["a major triad in second inversion", { bass: "G2", keys: "C4 E4" }, "CM/G"],
  ["a minor triad", { bass: "A2", keys: "C3 E3" }, "Am"],
  ["a diminished triad", { bass: "B2", keys: "D3 F3" }, "Bdim"],
  ["an augmented triad", { bass: "C3", keys: "E3 G#3" }, "Caug"],
  [
    "C, E and A flat, an augmented triad on A flat over C",
    { bass: "C3", keys: "E3 Ab3" },
    "Abaug/C",
  ],
  ["a chord with one pitch class in two octaves", { bass: "C2", keys: "C3 E3 G3 C4" }, "CM"],
  ["a suspended fourth", { bass: "C3", keys: "F3 G3" }, "Csus4"],
  ["a dominant seventh", { bass: "G2", keys: "B2 D3 F3" }, "G7"],
  ["a major seventh", { bass: "F2", keys: "A2 C3 E3" }, "Fmaj7"],
  ["a minor seventh over its root", { bass: "A2", keys: "C3 E3 G3" }, "Am7"],
  ["the same notes over C, a sixth chord", { bass: "C3", keys: "E3 G3 A3" }, "C6"],
  ["a half-diminished seventh", { bass: "B2", keys: "D3 F3 A3" }, "Bm7b5"],
  ["a dominant seventh with a flat ninth", { bass: "G2", keys: "B2 D3 F3 Ab3" }, "G7b9"],
  ["a secondary dominant with a sharp", { bass: "D2", keys: "F#3 A3 C4" }, "D7"],
];

describe("chord names", () => {
  it.each(CHORDS)("names %s", (_name, bar, symbol) => {
    expect(symbolsOf([bar])).toStrictEqual([symbol]);
  });
});

/** @hime5 fumx.test.conformance.keys */
const KEYS: readonly (readonly [string, readonly BarSpec[], string])[] = [
  [
    "I IV V I in G major",
    [
      { bass: "G2", keys: "B3 D4 G4" },
      { bass: "C3", keys: "C4 E4 G4" },
      { bass: "D3", keys: "A3 D4 F#4" },
      { bass: "G2", keys: "B3 D4 G4" },
    ],
    "G major",
  ],
  [
    "I IV V I in F major",
    [
      { bass: "F2", keys: "A3 C4 F4" },
      { bass: "Bb2", keys: "Bb3 D4 F4" },
      { bass: "C3", keys: "G3 C4 E4" },
      { bass: "F2", keys: "A3 C4 F4" },
    ],
    "F major",
  ],
  [
    "i iv V i in A minor with the raised seventh",
    [
      { bass: "A2", keys: "C4 E4 A4" },
      { bass: "D3", keys: "D4 F4 A4" },
      { bass: "E3", keys: "B3 E4 G#4" },
      { bass: "A2", keys: "C4 E4 A4" },
    ],
    "A minor",
  ],
  [
    "i VI VII i in D minor",
    [
      { bass: "D3", keys: "D4 F4 A4" },
      { bass: "Bb2", keys: "Bb3 D4 F4" },
      { bass: "C3", keys: "C4 E4 G4" },
      { bass: "D3", keys: "D4 F4 A4" },
    ],
    "D minor",
  ],
];

describe("keys", () => {
  it.each(KEYS)("reads %s", (_name, bars, key) => {
    expect(keyOf(bars)).toBe(key);
  });
});
