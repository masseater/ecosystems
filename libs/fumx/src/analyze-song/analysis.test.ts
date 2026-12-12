import { Array as Arr, Option, String as Str, pipe } from "effect";
import { Note as TonalNote } from "tonal";
import { describe, expect, it } from "vite-plus/test";

import type { Bar, Note, Song } from "#/song/index.ts";
import { TICKS_PER_WHOLE } from "#/ticks.ts";

import { analyze } from "./analysis.ts";
import { soundingsOf } from "./sounding.ts";

/** @hime5 fumx.test.analysis.first-bar */
const FIRST = 1;

/** @hime5 fumx.test.analysis.none */
const NONE = 0;

/** @hime5 fumx.test.analysis.full */
const FULL = 1;

/** @hime5 fumx.test.analysis.beats */
const BEATS = 4;

/** @hime5 fumx.test.analysis.bpm */
const BPM = 120;

/** @hime5 fumx.test.analysis.bar-spec */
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

/** @hime5 fumx.test.analysis.two-five-one */
const twoFiveOne = songOf([
  { bass: "D2", keys: "F3 A3 C4" },
  { bass: "G2", keys: "F3 B3 D4" },
  { bass: "C2", keys: "E3 G3 B3" },
  { bass: "C2", keys: "E3 G3 B3" },
]);

describe("analyze", () => {
  it("reads the chords from the bass and harmony parts", () => {
    const chords = pipe(
      analyze(twoFiveOne).chords,
      Arr.map((chord) => `${String(chord.from.bar)} ${chord.symbol}`),
    );

    expect(chords).toStrictEqual(["1 Dm7", "2 G7", "3 Cmaj7"]);
  });

  it("reads the key of the whole song", () => {
    const key = pipe(
      analyze(twoFiveOne).key,
      Option.map((found) => `${found.tonic} ${found.mode}`),
    );

    expect(key).toStrictEqual(Option.some("C major"));
  });

  it("finds bars that repeat the bar before them", () => {
    const repeats = pipe(
      analyze(twoFiveOne).repeats,
      Arr.map((range) => `${String(range.fromBar)}-${String(range.toBar)}`),
    );

    expect(repeats).toStrictEqual(["3-4"]);
  });

  it("returns nothing for a song without bars", () => {
    expect(analyze(songOf([]))).toStrictEqual({
      bars: 0,
      key: Option.none(),
      keys: [],
      chords: [],
      repeats: [],
    });
  });
});

describe("analyze positions", () => {
  it("gives each chord its start and end in ticks", () => {
    const spans = pipe(
      analyze(twoFiveOne).chords,
      Arr.map(
        (chord) =>
          `${String(chord.start / TICKS_PER_WHOLE)}-${String(chord.end / TICKS_PER_WHOLE)}`,
      ),
    );

    expect(spans).toStrictEqual(["0-1", "1-2", "2-4"]);
  });

  it("keeps the written spelling of each sounding note", () => {
    const spellings = pipe(
      soundingsOf(songOf([{ bass: "Eb2", keys: "D#4 F##4" }])),
      Arr.map((sounding) => sounding.spelling),
    );

    expect(spellings).toStrictEqual(["Eb2", "D#4", "F##4"]);
  });
});
