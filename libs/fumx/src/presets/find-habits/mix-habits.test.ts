import { expect, it } from "@effect/vitest";
import { Array as Arr, pipe } from "effect";

import type { MixFact } from "#/presets/mix-facts.ts";
import type { MixHabit } from "#/presets/mix-habit.ts";

import type { StyleSong } from "./habits.ts";
import { mixHabitsOf } from "./mix-habits.ts";
import type { MixHabitFound } from "./mix-habits.ts";

/** @hime5 fumx.test.mix-habits.level */
const LEVEL: MixHabit = { type: "level", track: "bass", decibels: -3 };

/** @hime5 fumx.test.mix-habits.pan */
const PAN: MixHabit = { type: "pan", track: "lead", pan: 0.5 };

/** @hime5 fumx.test.mix-habits.send */
const SEND: MixHabit = { type: "send", track: "kit", bus: "reverb", amount: 0.3 };

/** @hime5 fumx.test.mix-habits.column */
const COLUMN = 1;

/** @hime5 fumx.test.mix-habits.bars */
const BARS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 } as const;

const factAt = (habit: MixHabit, bar: number): MixFact => ({
  habit,
  place: { bar, line: bar, column: COLUMN },
});

const songOf = (name: string, mix: readonly MixFact[]): StyleSong => ({ name, steps: [], mix });

/** @hime5 fumx.test.mix-habits.songs */
const SONGS: readonly StyleSong[] = [
  songOf("one", [factAt(LEVEL, BARS.first), factAt(PAN, BARS.second), factAt(SEND, BARS.third)]),
  songOf("two", [factAt(LEVEL, BARS.third), factAt(LEVEL, BARS.fourth), factAt(PAN, BARS.first)]),
  songOf("three", [factAt(PAN, BARS.fifth)]),
];

/** @hime5 fumx.test.mix-habits.summary */
interface Summary {
  readonly key: string;
  readonly songs: number;
  readonly count: number;
}

const summary = (found: readonly MixHabitFound[]): readonly Summary[] =>
  pipe(
    found,
    Arr.map((each) => ({ key: each.key, songs: each.songs, count: each.count })),
  );

it("counts the songs and the places of each mix habit, the most shared first", () => {
  expect(summary(mixHabitsOf({ songs: SONGS, minSongs: 2 }))).toStrictEqual([
    { key: "lead pan 50%", songs: 3, count: 3 },
    { key: "bass volume -3dB from loudest", songs: 2, count: 3 },
  ]);
});

it("keeps every place of a habit as its evidence", () => {
  const found = mixHabitsOf({ songs: SONGS, minSongs: 2 });

  expect(
    pipe(
      found,
      Arr.map((each) => each.evidence),
      Arr.flatten,
      Arr.map((place) => `${place.song}:${String(place.bar)}`),
    ),
  ).toStrictEqual(["one:2", "two:1", "three:5", "one:1", "two:3", "two:4"]);
});

it("needs the habit in enough songs", () => {
  expect(mixHabitsOf({ songs: SONGS, minSongs: 4 })).toStrictEqual([]);
  expect(summary(mixHabitsOf({ songs: SONGS, minSongs: 1 }))).toStrictEqual([
    { key: "lead pan 50%", songs: 3, count: 3 },
    { key: "bass volume -3dB from loudest", songs: 2, count: 3 },
    { key: "kit send reverb 30%", songs: 1, count: 1 },
  ]);
});
