import { numberOption } from "@r_masseater/lint-host";
import { Array as Arr, Option, pipe } from "effect";
import { Note, VoiceLeading } from "tonal";

import type { Sounding } from "#/analysis.ts";
import { defineRule } from "#/check-songs/index.ts";
import type { Rule } from "#/check-songs/index.ts";
import { TICKS_PER_WHOLE } from "#/index.ts";
import { hasRole, neighborsOf, onsetsOf, reporterOf, tracksOf } from "#/presets/voices.ts";
import type { Onset, Reporter } from "#/presets/voices.ts";

/** @hime5 fumx.voice-jump.major-third */
const MAJOR_THIRD = 4;

/** @hime5 fumx.voice-jump.min-voices */
const MIN_VOICES = 3;

/** @hime5 fumx.voice-jump.nearby-wholes */
const NEARBY_WHOLES = 1.5;

/** @hime5 fumx.voice-jump.nearby */
const NEARBY = NEARBY_WHOLES * TICKS_PER_WHOLE;

const maxMove = numberOption({ key: "max", fallback: MAJOR_THIRD });

/** @hime5 fumx.voice-jump.chord */
interface Chord {
  readonly first: Sounding;
  readonly pitches: readonly number[];
}

const chordOf = (onset: Onset): Chord => ({
  first: Arr.headNonEmpty(onset),
  pitches: pipe(
    onset,
    Arr.map((sounding) => sounding.midi),
    Arr.dedupe,
  ),
});

const midiOf = (note: string): Option.Option<number> => Option.fromNullishOr(Note.midi(note));

const sizeOf = ([from, to]: readonly [string, string]): Option.Option<number> =>
  Option.map(Option.all([midiOf(from), midiOf(to)]), ([start, end]) => Math.abs(end - start));

const namesOf = (chord: Chord): string[] =>
  pipe(
    chord.pitches,
    Arr.map((midi) => Note.fromMidi(midi)),
  );

const movesOf = (previous: Chord, next: Chord): readonly number[] => {
  const { moves } = VoiceLeading.get(namesOf(previous), namesOf(next));
  return pipe(moves, Arr.map(sizeOf), Arr.getSomes);
};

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

const chordsOf = (track: readonly Sounding[]): readonly Chord[] =>
  pipe(
    onsetsOf(track),
    Arr.map(chordOf),
    Arr.filter((chord) => chord.pitches.length >= MIN_VOICES),
  );

/** @hime5 fumx.voice-jump.rule */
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
