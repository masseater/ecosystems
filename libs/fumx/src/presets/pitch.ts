import { Array as Arr, Option, String as Str, pipe } from "effect";

/** @hime5 fumx.pitch.class-names Pitch class spellings from C upward, indexed by semitone. */
const NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

/** @hime5 fumx.pitch.name-pattern Pattern of a scientific pitch name such as C#4 or Bb-1, capturing letter, accidentals and octave. */
const PITCH = /^(?<letter>[A-G])(?<accidental>##|#|bb|b)?(?<octave>-?\d+)$/u;

/** @hime5 fumx.pitch.octave-semitones Semitones in an octave. */
const OCTAVE = 12;

/** @hime5 fumx.pitch.octave-offset Shift between MIDI octave numbering and scientific pitch octaves, where MIDI 60 is C4. */
const OCTAVE_OFFSET = 1;

/** @hime5 fumx.pitch.sharp Accidental mark that raises a pitch by a semitone. */
const SHARP = "#";

/** @hime5 fumx.pitch.flat Accidental mark that lowers a pitch by a semitone. */
const FLAT = "b";

export const pitchClassOf = (midi: number): number => ((midi % OCTAVE) + OCTAVE) % OCTAVE;

export const nameOf = (midi: number): string =>
  `${Option.getOrElse(Arr.get(NAMES, pitchClassOf(midi)), () => "?")}${String(Math.floor(midi / OCTAVE) - OCTAVE_OFFSET)}`;

const countOf =
  (mark: string) =>
  (text: string): number =>
    pipe(
      Str.split(text, ""),
      Arr.filter((character) => character === mark),
    ).length;

interface PitchParts {
  readonly letter: string;
  readonly accidental: string;
  readonly octave: string;
}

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
