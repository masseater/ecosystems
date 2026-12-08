import { Array as Arr, Option, pipe } from "effect";
import { Note, VoiceLeading } from "tonal";

import type { Sounding } from "#/analysis.ts";
import { defineRule } from "#/check-songs/index.ts";
import type { Rule } from "#/check-songs/index.ts";
import { TICKS_PER_WHOLE } from "#/index.ts";
import { numberOption } from "#/presets/options.ts";
import { hasRole, neighborsOf, onsetsOf, reporterOf, tracksOf } from "#/presets/voices.ts";
import type { Onset, Reporter } from "#/presets/voices.ts";

/**
 * Default largest step in semitones a chord voice may move to the next chord.
 * @hime5 fumx.voice-jump.major-third
 */
const MAJOR_THIRD = 4;

/**
 * Fewest distinct pitches an onset needs to be treated as a chord whose voice leading is checked.
 * @hime5 fumx.voice-jump.min-voices
 */
const MIN_VOICES = 3;

/**
 * Length in whole notes within which two chords are close enough for their voice leading to matter.
 * @hime5 fumx.voice-jump.nearby-wholes
 */
const NEARBY_WHOLES = 1.5;

/**
 * Distance in ticks between chord onsets within which voice leading is checked.
 * @hime5 fumx.voice-jump.nearby
 */
const NEARBY = NEARBY_WHOLES * TICKS_PER_WHOLE;

/** Reads the largest allowed voice movement in semitones from the rule's options. */
const maxMove = numberOption({ key: "max", fallback: MAJOR_THIRD });

/**
 * Notes struck together on one accompaniment track, with the first note for reporting and the
 * distinct pitches.
 */
interface Chord {
  readonly first: Sounding;
  readonly pitches: readonly number[];
}

/** Builds a chord from the notes starting at one onset. */
const chordOf = (onset: Onset): Chord => ({
  first: Arr.headNonEmpty(onset),
  pitches: pipe(
    onset,
    Arr.map((sounding) => sounding.midi),
    Arr.dedupe,
  ),
});

/** Converts a note name into its MIDI pitch, if tonal can read it. */
const midiOf = (note: string): Option.Option<number> => Option.fromNullishOr(Note.midi(note));

/** Measures in semitones how far one voice moves between two note names. */
const sizeOf = ([from, to]: readonly [string, string]): Option.Option<number> =>
  Option.map(Option.all([midiOf(from), midiOf(to)]), ([start, end]) => Math.abs(end - start));

/** Spells each pitch of a chord as a note name for tonal's voice leading. */
const namesOf = (chord: Chord): string[] =>
  pipe(
    chord.pitches,
    Arr.map((midi) => Note.fromMidi(midi)),
  );

/** Sizes of each voice movement in the smoothest leading from one chord to the next. */
const movesOf = (previous: Chord, next: Chord): readonly number[] => {
  const { moves } = VoiceLeading.get(namesOf(previous), namesOf(next));
  return pipe(moves, Arr.map(sizeOf), Arr.getSomes);
};

/** Reports a chord change close in time where some voices leap farther than the allowed step. */
const checkChange =
  (report: Reporter, max: number) =>
  ([previous, next]: readonly [Chord, Chord]): void => {
    const leaps = pipe(
      movesOf(previous, next),
      Arr.filter((move) => move > max),
    );
    if (next.first.start - previous.first.start <= NEARBY && Arr.isReadonlyArrayNonEmpty(leaps)) {
      report(`${String(next.first.line)}:${String(next.first.start)}`, {
        line: next.first.line,
        column: next.first.column,
        message: `${String(leaps.length)} voices of ${next.first.track} leap more than ${String(max)} semitones into the next chord`,
        detail: "Keep shared notes and move each voice to the closest note",
      });
    }
  };

/** Groups an accompaniment track into chords with enough voices to judge their leading. */
const chordsOf = (track: readonly Sounding[]): readonly Chord[] =>
  pipe(
    onsetsOf(track),
    Arr.map(chordOf),
    Arr.filter((chord) => chord.pitches.length >= MIN_VOICES),
  );

/**
 * Lint rule that flags accompaniment voices leaping instead of moving to the nearest note of the
 * next chord.
 * @hime5 fumx.voice-jump.rule
 */
export const voiceJump: Rule = defineRule({
  meta: { description: "Chord voices move to the nearest note of the next chord" },
  check: (context) => {
    const check = checkChange(reporterOf(context), maxMove(context.options));
    const harmony = pipe(context.soundings, Arr.filter(hasRole(["harmony"])));
    for (const track of tracksOf(harmony)) {
      for (const change of neighborsOf(chordsOf(track))) {
        check(change);
      }
    }
  },
});
