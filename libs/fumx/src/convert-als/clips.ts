import { Array as Arr, Option, Order, pipe } from "effect";

import type { From } from "#/from.ts";

import type { AlsClip } from "./live-set.ts";

/**
 * Zero, used both as a loop length that means no loop and as an off velocity Live writes when none
 * was set.
 * @hime5 fumx.clips.none
 */
const NONE = 0;

/**
 * Note as it sounds in the arrangement after the clip's markers and looping are applied, in beats.
 */
export interface PlayedNote {
  readonly beat: number;
  readonly length: number;
  readonly midi: number;
  readonly velocity: number;
  readonly release: number;
}

/**
 * One run through a section of a clip's notes, placed at an arrangement beat, from a clip-relative
 * start to end.
 */
interface Pass {
  readonly at: number;
  readonly from: number;
  readonly to: number;
}

/** Enabled note read from a clip's key tracks before any looping is applied. */
interface SourceNote {
  readonly time: number;
  readonly end: number;
  readonly midi: number;
  readonly velocity: number;
  readonly release: number;
}

/**
 * Release velocity given to a note whose off velocity is missing or zero, Live's neutral note-off
 * value.
 * @hime5 fumx.clips.default-release
 */
const DEFAULT_RELEASE = 64;

/** Remainder that stays non-negative for negative values, so a loop offset wraps into the loop. */
const modulo = (value: number, size: number): number => ((value % size) + size) % size;

/**
 * Splits a clip's playing time into the runs through its notes, repeating the loop region when
 * looping is on.
 */
const passesOf: From<AlsClip, readonly Pass[]> = (clip) => {
  const start = clip.CurrentStart.Value;
  const length = clip.CurrentEnd.Value - start;
  const loopStart = clip.Loop.LoopStart.Value;
  const loopLength = clip.Loop.LoopEnd.Value - loopStart;
  if (clip.Loop.LoopOn.Value === "false" || loopLength <= NONE) {
    return [{ at: start, from: loopStart, to: loopStart + length }];
  }
  const first = loopStart + modulo(clip.Loop.StartRelative.Value, loopLength);
  const walk = (elapsed: number, from: number, passes: readonly Pass[]): readonly Pass[] => {
    if (elapsed >= length) {
      return passes;
    }
    const span = Math.min(clip.Loop.LoopEnd.Value - from, length - elapsed);
    return walk(elapsed + span, loopStart, [
      ...passes,
      { at: start + elapsed, from, to: from + span },
    ]);
  };
  return walk(NONE, first, []);
};

/** Rounds a note's off velocity, falling back to the default release when it is missing or zero. */
const releaseOf = (offVelocity: number | undefined): number =>
  pipe(
    Option.fromUndefinedOr(offVelocity),
    Option.filter((off) => off !== NONE),
    Option.match({ onNone: () => DEFAULT_RELEASE, onSome: Math.round }),
  );

/** Collects every enabled note of a clip across its key tracks with its pitch and velocities. */
const sourceNotesOf: From<AlsClip, readonly SourceNote[]> = (clip) =>
  pipe(
    clip.Notes.KeyTracks.KeyTrack ?? [],
    Arr.flatMap((keyTrack) =>
      pipe(
        keyTrack.Notes.MidiNoteEvent ?? [],
        Arr.filter((note) => note.IsEnabled !== "false"),
        Arr.map((note): SourceNote => ({
          time: note.Time,
          end: note.Time + note.Duration,
          midi: keyTrack.MidiKey.Value,
          velocity: Math.round(note.Velocity),
          release: releaseOf(note.OffVelocity),
        })),
      ),
    ),
  );

/**
 * Places the notes that start inside one pass at their arrangement beats, cutting lengths at the
 * end of the pass.
 */
const inPass =
  (notes: readonly SourceNote[]): From<Pass, readonly PlayedNote[]> =>
  (pass) =>
    pipe(
      notes,
      Arr.filter((note) => note.time >= pass.from && note.time < pass.to),
      Arr.map((note): PlayedNote => ({
        beat: pass.at + note.time - pass.from,
        length: Math.min(note.end, pass.to) - note.time,
        midi: note.midi,
        velocity: note.velocity,
        release: note.release,
      })),
    );

/** Order that sorts played notes by beat and then by MIDI pitch, so chords come out low to high. */
const byStartThenPitch = Order.combine(
  Order.mapInput(Order.Number, (note: PlayedNote) => note.beat),
  Order.mapInput(Order.Number, (note: PlayedNote) => note.midi),
);

/** Tells whether a clip is muted in Live, so its notes are left out. */
const isDisabled: From<AlsClip, boolean> = (clip) =>
  Option.exists(Option.fromUndefinedOr(clip.Disabled), (flag) => flag.Value === "true");

/**
 * Converts an Ableton clip into the notes it actually plays, honoring markers, looping and disabled
 * notes and clips.
 */
export const notesOfClip: From<AlsClip, readonly PlayedNote[]> = (clip) => {
  if (isDisabled(clip)) {
    return [];
  }
  const notes = sourceNotesOf(clip);
  return pipe(passesOf(clip), Arr.flatMap(inPass(notes)), Arr.sortBy(byStartThenPitch));
};
