import { Array as Arr, Number as Num, Option, String as Str, pipe } from "effect";

import type { Sounding } from "#/analysis.ts";
import { MIXER_PARAMETERS } from "#/index.ts";
import type { MixerParameter, Song } from "#/index.ts";

import type { MixHabit } from "./mix-habit.ts";

/**
 * Coarseness, in decibels, to which relative track levels are rounded so similar mixes match.
 * @hime5 fumx.mix-facts.decibel-step
 */
const DECIBEL_STEP = 3;

/**
 * Number of steps per unit that pan positions are rounded to so similar mixes match.
 * @hime5 fumx.mix-facts.pan-steps
 */
const PAN_STEPS = 4;

/**
 * Number of steps per unit that send amounts are rounded to so similar mixes match.
 * @hime5 fumx.mix-facts.send-steps
 */
const SEND_STEPS = 10;

/**
 * Line reported when a track has no sounding to point at, and the count of leading bars skipped
 * when finding section starts.
 * @hime5 fumx.mix-facts.first-line
 */
const FIRST_LINE = 1;

/**
 * Column reported when a track has no sounding to point at.
 * @hime5 fumx.mix-facts.first-column
 */
const FIRST_COLUMN = 1;

/**
 * Numeric suffix a duplicated track gets, removed so copies share the habits of the original.
 * @hime5 fumx.mix-facts.copy-suffix
 */
const COPY = /-\d+$/u;

/** Bar, line and column in the song text where a mix habit is reported. */
export interface MixPlace {
  readonly bar: number;
  readonly line: number;
  readonly column: number;
}

/** A mix habit found in a song together with where in the text it is reported. */
export interface MixFact {
  readonly habit: MixHabit;
  readonly place: MixPlace;
}

/** One track of a read song with its mixer settings and sends. */
type Track = Song["tracks"][number];

/** Strips the copy suffix from a track name so duplicated tracks count as one. */
export const trackKeyOf = (name: string): string => Str.replace(COPY, "")(name);

/** Rounds a value to the nearest fraction of the given number of steps. */
const stepped =
  (steps: number) =>
  (value: number): number =>
    Math.round(value * steps) / steps;

/** Rounds a level in decibels to the nearest step so small differences do not split habits. */
const decibelsStepped = (decibels: number): number =>
  Math.round(decibels / DECIBEL_STEP) * DECIBEL_STEP;

/**
 * Finds the first sounding of a track at or after a bar, to report a habit where the reader sees
 * that track.
 */
export const placeIn =
  (soundings: readonly Sounding[]) =>
  ({ track, bar }: Readonly<{ track: string; bar: number }>): MixPlace =>
    pipe(
      soundings,
      Arr.findFirst((sounding) => sounding.track === track && sounding.bar >= bar),
      Option.match({
        onNone: () => ({ bar, line: FIRST_LINE, column: FIRST_COLUMN }),
        onSome: (sounding) => ({ bar, line: sounding.line, column: sounding.column }),
      }),
    );

/** Finds the highest track volume of a song, the reference for relative levels. */
const loudestOf = (tracks: readonly Track[]): number =>
  pipe(
    tracks,
    Arr.map((track) => track.mixer.volumeDecibels),
    Arr.match({ onEmpty: () => Number.NEGATIVE_INFINITY, onNonEmpty: Arr.max(Num.Order) }),
  );

/** Derives the level, pan and send habits of one track relative to the loudest track. */
const levelHabitsOf =
  (tracks: readonly Track[]) =>
  (track: Track): readonly MixHabit[] => [
    {
      type: "level",
      track: trackKeyOf(track.name),
      decibels: decibelsStepped(track.mixer.volumeDecibels - loudestOf(tracks)),
    },
    { type: "pan", track: trackKeyOf(track.name), pan: stepped(PAN_STEPS)(track.mixer.pan) },
    ...pipe(
      track.sends,
      Arr.map((send): MixHabit => ({
        type: "send",
        track: trackKeyOf(track.name),
        bus: trackKeyOf(send.bus),
        amount: stepped(SEND_STEPS)(send.amount),
      })),
    ),
  ];

/** Lists the bars after the first where a section or mark begins. */
const sectionStartsOf = (song: Song): readonly number[] =>
  pipe(
    song.bars,
    Arr.drop(FIRST_LINE),
    Arr.filter((bar) => Option.isSome(bar.section) || Option.isSome(bar.mark)),
    Arr.map((bar) => bar.index),
  );

/** One parameter automation of a read song. */
type Automation = Song["automations"][number];

/**
 * Tells whether an automation changes a mixer parameter, the only automations treated as mix moves.
 */
const isMove = (
  automation: Automation,
): automation is Automation & {
  readonly parameter: MixerParameter;
} => Arr.contains(MIXER_PARAMETERS, automation.parameter);

/** Tells whether an automation rises or falls. */
const directionOf = (automation: Automation): "up" | "down" => {
  if (automation.to.value > automation.from.value) {
    return "up";
  }
  return "down";
};

/** A move habit with the bar and the automated track it was found at. */
type Moved = Readonly<{ habit: MixHabit; bar: number; target: string }>;

/**
 * Finds the moves of an automation that end right before or start right after a section boundary.
 */
const movesOf =
  (starts: readonly number[]) =>
  (automation: Automation): readonly Moved[] => {
    if (!isMove(automation) || automation.from.value === automation.to.value) {
      return [];
    }
    const direction = directionOf(automation);
    const end = automation.bar + automation.bars;
    const base = {
      type: "move" as const,
      track: trackKeyOf(automation.target),
      parameter: automation.parameter,
      direction,
    };
    return [
      ...pipe(
        starts,
        Arr.filter((start) => start === end),
        Arr.map((start) => ({
          habit: { ...base, edge: "before" as const },
          bar: start,
          target: automation.target,
        })),
      ),
      ...pipe(
        starts,
        Arr.filter((start) => start === automation.bar),
        Arr.map((start) => ({
          habit: { ...base, edge: "after" as const },
          bar: start,
          target: automation.target,
        })),
      ),
    ];
  };

/**
 * Collects every mix habit of a song with the place to report it, from track settings and
 * automations.
 */
export const mixFactsOf =
  (soundings: readonly Sounding[]) =>
  (song: Song): readonly MixFact[] => {
    const place = placeIn(soundings);
    const firstBar = pipe(
      Arr.head(song.bars),
      Option.match({ onNone: () => FIRST_LINE, onSome: (bar) => bar.index }),
    );
    const moves = movesOf(sectionStartsOf(song));
    return [
      ...pipe(
        song.tracks,
        Arr.flatMap((track) =>
          pipe(
            levelHabitsOf(song.tracks)(track),
            Arr.map((habit) => ({ habit, place: place({ track: track.name, bar: firstBar }) })),
          ),
        ),
      ),
      ...pipe(
        song.automations,
        Arr.flatMap(moves),
        Arr.map(({ habit, bar, target }) => ({ habit, place: place({ track: target, bar }) })),
      ),
    ];
  };
