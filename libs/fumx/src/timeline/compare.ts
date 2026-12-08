import { Array as Arr, Option, Record as Rec, pipe } from "effect";

import type { From } from "#/from.ts";
import type { Song } from "#/song/index.ts";

import type { LaidBar } from "./layout.ts";
import { controllerKeyOf } from "./plan.ts";
import type { Plan } from "./plan.ts";
import { microsecondsOf } from "./tempo-units.ts";

/**
 * Count of a key absent from a tally.
 * @hime5 fumx.compare.none
 */
const NONE = 0;

/**
 * Offset to the previous tempo point when dropping repeats.
 * @hime5 fumx.compare.next
 */
const NEXT = 1;

/**
 * MIDI number given to a drum hit whose voice the plan does not map.
 * @hime5 fumx.compare.unknown-voice
 */
const UNKNOWN = -1;

/**
 * Largest MIDI velocity, which a share between zero and one is scaled to.
 * @hime5 fumx.compare.full-velocity
 */
const FULL = 127;

/**
 * Release velocity MIDI assumes when a note sets none.
 * @hime5 fumx.compare.default-release
 */
const DEFAULT_RELEASE = 64;

/**
 * Decimal places control values are rounded to so float noise does not count as a difference.
 * @hime5 fumx.compare.decimals
 */
const DECIMALS = 9;

/**
 * Most missing or extra keys listed per tally, to keep reports short.
 * @hime5 fumx.compare.shown
 */
const SHOWN = 20;

/** Counts of expected and actual events of one kind, with samples of those missing and extra. */
export interface Tally {
  readonly expected: number;
  readonly actual: number;
  readonly missing: readonly string[];
  readonly extra: readonly string[];
}

/**
 * Result of checking a written song against its source timeline, per event kind, and whether all
 * agree.
 */
export interface Comparison {
  readonly notes: Tally;
  readonly controls: Tally;
  readonly tempo: Tally;
  readonly lyrics: Tally;
  readonly marks: Tally;
  readonly matches: boolean;
}

/** Counts how often each key occurs. */
const countsOf: From<readonly string[], Readonly<Record<string, number>>> = (keys) =>
  pipe(
    keys,
    Arr.groupBy((key) => key),
    Rec.map((same) => same.length),
  );

/** Lists keys that occur more often in one count than in the other, up to the shown limit. */
const surplusOf =
  (
    over: Readonly<Record<string, number>>,
  ): From<Readonly<Record<string, number>>, readonly string[]> =>
  (under) =>
    pipe(
      Rec.toEntries(over),
      Arr.flatMap(([key, count]) => {
        const left = count - Option.getOrElse(Rec.get(under, key), () => NONE);
        if (left > NONE) {
          return Arr.makeBy(left, () => key);
        }
        return [];
      }),
      Arr.take(SHOWN),
    );

/** Compares expected and actual event keys into counts and lists of missing and extra ones. */
const tallyOf = (expected: readonly string[], actual: readonly string[]): Tally => {
  const wanted = countsOf(expected);
  const found = countsOf(actual);
  return {
    expected: expected.length,
    actual: actual.length,
    missing: surplusOf(wanted)(found),
    extra: surplusOf(found)(wanted),
  };
};

/** Scales a share between zero and one to a MIDI velocity. */
const byteOf: From<number, number> = (share) => Math.round(share * FULL);

/** Gives a note's release as a MIDI velocity, the MIDI default when it sets none. */
const releaseOf: From<Option.Option<number>, number> = (release) =>
  Option.match(release, { onNone: () => DEFAULT_RELEASE, onSome: byteOf });

/** Joins the fields of an event into a key that compares equal events. */
const keyOf: From<readonly (string | number)[], string> = (parts) =>
  pipe(parts, Arr.map(String), Arr.join(" "));

/** Keys every note the plan meant to write. */
const expectedNotesOf: From<Plan, readonly string[]> = (plan) =>
  pipe(
    plan.parts,
    Arr.flatMap((planned) =>
      pipe(
        planned.part.notes,
        Arr.map((note) =>
          keyOf([
            planned.name,
            note.tick,
            note.end - note.tick,
            note.midi,
            note.velocity,
            note.release,
          ]),
        ),
      ),
    ),
  );

/**
 * Keys every note and drum hit read back from the written song, mapping drum voices to MIDI
 * numbers.
 */
const actualNotesOf: From<Omit<CompareInput, "bars">, readonly string[]> = ({ plan, song }) => {
  const voices = new Map(
    pipe(
      Arr.fromIterable(plan.drumVoices),
      Arr.map(([midi, name]) => [name, midi] as const),
    ),
  );
  const notes = pipe(
    song.notes,
    Arr.map((note) =>
      keyOf([
        note.track,
        note.start,
        note.length,
        note.midi,
        byteOf(note.velocity),
        releaseOf(note.releaseVelocity),
      ]),
    ),
  );
  const hits = pipe(
    song.hits,
    Arr.map((hit) =>
      keyOf([
        hit.track,
        hit.start,
        hit.length,
        voices.get(hit.voice) ?? UNKNOWN,
        byteOf(hit.velocity),
        releaseOf(hit.releaseVelocity),
      ]),
    ),
  );
  return [...notes, ...hits];
};

/** Writes a number with float noise removed. */
const rounded: From<number, string> = (value) => String(Number(value.toFixed(DECIMALS)));

/** Keys every control change the plan meant to write. */
const expectedControlsOf: From<Plan, readonly string[]> = (plan) =>
  pipe(
    plan.parts,
    Arr.flatMap((planned) =>
      pipe(
        planned.controls,
        Arr.map((control) =>
          keyOf([planned.name, controllerKeyOf(control), control.tick, rounded(control.value)]),
        ),
      ),
    ),
  );

/** Keys every control change read back from the written song. */
const actualControlsOf: From<Song, readonly string[]> = (song) =>
  pipe(
    song.controls,
    Arr.map((control) =>
      keyOf([
        control.track,
        controllerKeyOf({ controller: control.controller }),
        control.start,
        rounded(control.value),
      ]),
    ),
  );

/** A tempo at a tick, with the tempo it ramps to if any. */
interface TempoPoint {
  readonly tick: number;
  readonly microseconds: number;
  readonly target: Option.Option<number>;
}

/**
 * Placeholder in a tempo key for a step that does not ramp.
 * @hime5 fumx.compare.flat
 */
const FLAT = "-";

/** Tells whether a tempo point repeats the previous one without a ramp, which changes nothing. */
const isFlatRepeat = (point: TempoPoint, previous: TempoPoint): boolean =>
  Option.isNone(point.target) &&
  Option.isNone(previous.target) &&
  previous.microseconds === point.microseconds;

/** Keys the tempo points that change something, dropping repeats. */
const changesOf: From<readonly TempoPoint[], readonly string[]> = (points) =>
  pipe(
    points,
    Arr.filter((point, index) =>
      pipe(
        Arr.get(points, index - NEXT),
        Option.match({
          onNone: () => true,
          onSome: (previous) => !isFlatRepeat(point, previous),
        }),
      ),
    ),
    Arr.map(({ tick, microseconds, target }) =>
      keyOf([tick, microseconds, Option.getOrElse(target, () => FLAT)]),
    ),
  );

/** Keys the tempo changes the laid-out bars meant to write. */
const expectedTempoOf: From<readonly LaidBar[], readonly string[]> = (bars) =>
  changesOf(
    pipe(
      bars,
      Arr.flatMap((bar) =>
        pipe(
          bar.tempo,
          Arr.map((step): TempoPoint => ({
            tick: bar.start + step.offset,
            microseconds: step.microseconds,
            target: step.target,
          })),
        ),
      ),
    ),
  );

/** Reads the tempo points of a song bar, its steps or else its single tempo. */
const barPointsOf: From<Song["bars"][number], readonly TempoPoint[]> = (bar) => {
  if (Arr.isReadonlyArrayNonEmpty(bar.tempoSteps)) {
    return pipe(
      bar.tempoSteps,
      Arr.map((step): TempoPoint => ({
        tick: bar.start + step.offset,
        microseconds: microsecondsOf(step.bpm),
        target: pipe(step.target, Option.map(microsecondsOf)),
      })),
    );
  }
  return [{ tick: bar.start, microseconds: microsecondsOf(bar.tempo.bpm), target: Option.none() }];
};

/** Keys the tempo changes read back from the written song. */
const actualTempoOf: From<Song, readonly string[]> = (song) =>
  changesOf(pipe(song.bars, Arr.flatMap(barPointsOf)));

/** Keys every lyric the plan meant to attach to notes. */
const expectedLyricsOf: From<Plan, readonly string[]> = (plan) =>
  pipe(
    plan.parts,
    Arr.flatMap((planned) =>
      pipe(
        planned.lines,
        Arr.flatten,
        Arr.flatMap((group) =>
          pipe(
            group.lyric,
            Option.map((text) => keyOf([planned.name, group.start, text])),
            Option.toArray,
          ),
        ),
      ),
    ),
  );

/** Keys the sung syllable of a note, ignoring notes without one. */
const syllableKeyOf: From<Song["notes"][number], Option.Option<string>> = (note) =>
  pipe(
    note.lyric,
    Option.flatMap((lyric) => {
      if (lyric.kind === "syllable") {
        return Option.some(keyOf([note.track, note.start, lyric.text]));
      }
      return Option.none();
    }),
  );

/** Keys every distinct syllable read back from the written song. */
const actualLyricsOf: From<Song, readonly string[]> = (song) =>
  pipe(song.notes, Arr.map(syllableKeyOf), Arr.getSomes, Arr.dedupe);

/** Keys the marker texts the laid-out bars meant to write. */
const expectedMarksOf: From<readonly LaidBar[], readonly string[]> = (bars) =>
  pipe(
    bars,
    Arr.filter((bar) => Arr.isReadonlyArrayNonEmpty(bar.marks)),
    Arr.map((bar) => keyOf([bar.start, Arr.join(bar.marks, " / ")])),
  );

/** Keys the marks read back from the bars of the written song. */
const actualMarksOf: From<Song, readonly string[]> = (song) =>
  pipe(
    song.bars,
    Arr.map((bar) =>
      pipe(
        bar.mark,
        Option.map((mark) => keyOf([bar.start, mark])),
      ),
    ),
    Arr.getSomes,
  );

/** Tells whether a tally found nothing missing or extra. */
const isClean: From<Tally, boolean> = (tally) =>
  !Arr.isReadonlyArrayNonEmpty(tally.missing) && !Arr.isReadonlyArrayNonEmpty(tally.extra);

/** The plan and laid-out bars a song was written from, and the song read back from that text. */
export interface CompareInput {
  readonly plan: Plan;
  readonly bars: readonly LaidBar[];
  readonly song: Song;
}

/**
 * Checks that reading a written song gives back the notes, controls, tempo, lyrics and marks it was
 * written from.
 */
export const compareWithSong: From<CompareInput, Comparison> = ({ plan, bars, song }) => {
  const tallies = {
    notes: tallyOf(expectedNotesOf(plan), actualNotesOf({ plan, song })),
    controls: tallyOf(expectedControlsOf(plan), actualControlsOf(song)),
    tempo: tallyOf(expectedTempoOf(bars), actualTempoOf(song)),
    lyrics: tallyOf(expectedLyricsOf(plan), actualLyricsOf(song)),
    marks: tallyOf(expectedMarksOf(bars), actualMarksOf(song)),
  };
  return { ...tallies, matches: pipe(Rec.values(tallies), Arr.every(isClean)) };
};
