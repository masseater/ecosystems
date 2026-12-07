import { Array as Arr, Option, String as Str, pipe } from "effect";

/**
 * Pitch class spellings from C upward, indexed by semitone.
 * @hime5 fumx.pitch.class-names
 */
const NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

/**
 * Pattern of a scientific pitch name such as C#4 or Bb-1, capturing letter, accidentals and octave.
 * @hime5 fumx.pitch.name-pattern
 */
const PITCH = /^(?<letter>[A-G])(?<accidental>##|#|bb|b)?(?<octave>-?\d+)$/u;

/**
 * Semitones in an octave.
 * @hime5 fumx.pitch.octave-semitones
 */
const OCTAVE = 12;

/**
 * Shift between MIDI octave numbering and scientific pitch octaves, where MIDI 60 is C4.
 * @hime5 fumx.pitch.octave-offset
 */
const OCTAVE_OFFSET = 1;

/**
 * Accidental mark that raises a pitch by a semitone.
 * @hime5 fumx.pitch.sharp
 */
const SHARP = "#";

/**
 * Accidental mark that lowers a pitch by a semitone.
 * @hime5 fumx.pitch.flat
 */
const FLAT = "b";

/** Reduces a MIDI note number to its position within the octave, also for negative numbers. */
export const pitchClassOf = (midi: number): number => ((midi % OCTAVE) + OCTAVE) % OCTAVE;

/** Spells a MIDI note number as a scientific pitch name for messages. */
export const nameOf = (midi: number): string =>
  `${Option.getOrElse(Arr.get(NAMES, pitchClassOf(midi)), () => "?")}${String(Math.floor(midi / OCTAVE) - OCTAVE_OFFSET)}`;

/** Counts how often an accidental mark appears in text. */
const countOf =
  (mark: string) =>
  (text: string): number =>
    pipe(
      Str.split(text, ""),
      Arr.filter((character) => character === mark),
    ).length;

/** Letter, accidentals and octave read from a pitch name. */
interface PitchParts {
  readonly letter: string;
  readonly accidental: string;
  readonly octave: string;
}

/** Splits a pitch name into its letter, accidentals and octave when it is well formed. */
const partsOf = (name: string): Option.Option<PitchParts> =>
  pipe(
    Option.fromNullishOr(PITCH.exec(name)),
    Option.flatMap((found) => Option.fromNullishOr(found.groups)),
    Option.flatMap((groups) =>
      Option.all({
        letter: Option.fromNullishOr(groups["letter"]),
        accidental: Option.some(groups["accidental"] ?? ""),
        octave: Option.fromNullishOr(groups["octave"]),
      }),
    ),
  );

/** Converts a scientific pitch name into a MIDI note number, if the name is valid. */
export const midiOf = (name: string): Option.Option<number> =>
  pipe(
    partsOf(name),
    Option.flatMap((parts) =>
      pipe(
        Arr.findFirstIndex(NAMES, (candidate) => candidate === parts.letter),
        Option.map(
          (letter) =>
            (Number(parts.octave) + OCTAVE_OFFSET) * OCTAVE +
            letter +
            countOf(SHARP)(parts.accidental) -
            countOf(FLAT)(parts.accidental),
        ),
      ),
    ),
  );
