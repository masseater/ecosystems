import { expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

import type { StyleTable } from "#/presets/style-table.ts";

import { habitsOf } from "./habits.ts";
import type { Habit, HabitLimits, StyleSong } from "./habits.ts";
import { styleSongFromText } from "./read.ts";

/** @hime5 fumx.test.habits.header */
const HEADER = `song "test"

instrument keys sample "keys.flac" root C4

track lead instrument keys role melody
track counter instrument keys role countermelody
track pad instrument keys role harmony
track bass instrument keys role bass
track kit instrument keys role drums
track free instrument keys

`;

/** @hime5 fumx.test.habits.chords */
const CHORDS: ReadonlyMap<string, readonly [string, string]> = new Map([
  ["C", ["C2", "[C3 E3 G3]"]],
  ["Dm", ["D2", "[D3 F3 A3]"]],
  ["Dm7", ["D2", "[C3 F3 A3]"]],
  ["Em", ["E2", "[E3 G3 B3]"]],
  ["E", ["E2", "[E3 G#3 B3]"]],
  ["E7", ["E2", "[D3 G#3 B3]"]],
  ["F", ["F2", "[C3 F3 A3]"]],
  ["FM7", ["F2", "[E3 A3 C4]"]],
  ["G", ["G2", "[D3 G3 B3]"]],
  ["G7", ["G2", "[D3 F3 B3]"]],
  ["Am", ["A2", "[C3 E3 A3]"]],
  ["Am7", ["A2", "[C3 G3 E4]"]],
  ["Cm7", ["C2", "[Eb3 G3 Bb3]"]],
  ["F7", ["F2", "[Eb3 A3 C4]"]],
  ["BbM7", ["Bb1", "[D3 F3 A3]"]],
  ["GM7", ["G2", "[F#3 B3 D4]"]],
  ["A7", ["A2", "[G3 C#4 E4]"]],
  ["F#m7", ["F#2", "[E3 A3 C#4]"]],
  ["Bm7", ["B2", "[D3 F#3 A3]"]],
]);

const bodyOf = (name: string): string => {
  const [bass, pad] = CHORDS.get(name) ?? ["C2", "[C3 E3 G3]"];
  return `\n  bass: ${bass} 1/1\n  pad: ${pad} 1/1\n}`;
};

const chordBars = (names: readonly string[]): string =>
  pipe(
    names,
    Arr.map((name) => `bar {${bodyOf(name)}`),
    Arr.join("\n"),
    Str.replace("bar {", "bar meter 4/4 tempo 120bpm {"),
  );

const songText = (body: string): string => `${HEADER}${body}\n`;

/** @hime5 fumx.test.habits.often */
const OFTEN = 18;

/** @hime5 fumx.test.habits.rare */
const RARE = 1;

/** @hime5 fumx.test.habits.always */
const ALWAYS = 10;

/** @hime5 fumx.test.habits.percent */
const PERCENT = 100;

/** @hime5 fumx.test.habits.baseline */
const BASELINE: StyleTable = {
  name: "baseline",
  source: "test",
  order: 2,
  transitions: Rec.fromEntries([
    [
      "I",
      Rec.fromEntries([
        ["IV", OFTEN],
        ["V", RARE],
        ["VIm", RARE],
      ]),
    ],
    ["IV", Rec.fromEntries([["V", ALWAYS]])],
    ["V", Rec.fromEntries([["I", ALWAYS]])],
  ]),
};

/** @hime5 fumx.test.habits.limits */
const LIMITS: HabitLimits = { songs: 2, share: 0.3, baseline: 0.1, seen: 5 };

const songOf = (name: string, chords: readonly string[]): Effect.Effect<StyleSong> =>
  styleSongFromText({ name, text: songText(chordBars(chords)) }).pipe(Effect.orDie);

/** @hime5 fumx.test.habits.summary */
interface Summary {
  readonly context: string;
  readonly next: string;
  readonly songs: number;
  readonly count: number;
  readonly percent: number;
  readonly baselinePercent: number;
}

const summary = (habits: readonly Habit[]): readonly Summary[] =>
  pipe(
    habits,
    Arr.map((habit) => ({
      context: habit.context,
      next: habit.next,
      songs: habit.songs,
      count: habit.count,
      percent: Math.round(habit.share * PERCENT),
      baselinePercent: Math.round(habit.baselineShare * PERCENT),
    })),
  );

const evidenceOf = (
  habits: readonly Habit[],
): readonly { readonly song: string; readonly bar: number }[] =>
  pipe(
    Arr.head(habits),
    Option.map((habit) =>
      pipe(
        habit.evidence,
        Arr.map((place) => ({ song: place.song, bar: place.bar })),
      ),
    ),
    Option.getOrElse(() => []),
  );

it.effect("finds a change the songs share that the baseline rarely makes", () =>
  Effect.gen(function* shared() {
    const songs = [
      yield* songOf("one", ["C", "Am", "F", "G", "C"]),
      yield* songOf("two", ["C", "Am", "F", "G", "C", "Am"]),
    ];
    const habits = habitsOf({ songs, baseline: BASELINE, limits: LIMITS });

    expect(summary(habits)).toStrictEqual([
      { context: "I", next: "VIm", songs: 2, count: 3, percent: 100, baselinePercent: 5 },
    ]);
    expect(evidenceOf(habits)).toStrictEqual([
      { song: "one", bar: 2 },
      { song: "two", bar: 2 },
      { song: "two", bar: 6 },
    ]);
  }),
);

it.effect("ignores changes the baseline makes often", () =>
  Effect.gen(function* usual() {
    const songs = [
      yield* songOf("one", ["C", "F", "G", "C"]),
      yield* songOf("two", ["C", "F", "G", "C"]),
    ];

    expect(habitsOf({ songs, baseline: BASELINE, limits: LIMITS })).toStrictEqual([]);
  }),
);

it.effect("needs the change in enough songs", () =>
  Effect.gen(function* once() {
    const songs = [
      yield* songOf("one", ["C", "Am", "F", "G", "C"]),
      yield* songOf("two", ["C", "F", "G", "C"]),
    ];

    expect(habitsOf({ songs, baseline: BASELINE, limits: LIMITS })).toStrictEqual([]);
    expect(
      summary(habitsOf({ songs, baseline: BASELINE, limits: { ...LIMITS, songs: 1 } })),
    ).toStrictEqual([
      { context: "I", next: "VIm", songs: 1, count: 1, percent: 50, baselinePercent: 5 },
    ]);
  }),
);

it.effect("needs the change to be what the songs usually do after that context", () =>
  Effect.gen(function* seldom() {
    const songs = [
      yield* songOf("one", ["C", "Am", "F", "G", "C", "F", "G", "C", "F", "G", "C", "F"]),
      yield* songOf("two", ["C", "Am", "F", "G", "C", "F", "G", "C", "F", "G", "C", "F"]),
    ];

    expect(habitsOf({ songs, baseline: BASELINE, limits: LIMITS })).toStrictEqual([]);
  }),
);

it.effect("puts the habits shared by the most songs first", () =>
  Effect.gen(function* ordered() {
    const songs = [
      yield* songOf("one", ["C", "G", "C", "Am"]),
      yield* songOf("two", ["C", "G", "C", "Am"]),
      yield* songOf("three", ["C", "G", "C"]),
    ];

    expect(summary(habitsOf({ songs, baseline: BASELINE, limits: LIMITS }))).toStrictEqual([
      { context: "I", next: "V", songs: 3, count: 3, percent: 60, baselinePercent: 5 },
      { context: "I", next: "VIm", songs: 2, count: 2, percent: 40, baselinePercent: 5 },
    ]);
  }),
);
