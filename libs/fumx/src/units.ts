import { groupsOf } from "@r_masseater/node-repo/text";
import { Option, String as Str, pipe } from "effect";
import { Note } from "tonal";

/**
 * Factor that turns kilohertz into hertz.
 * @hime5 fumx.units.kilo
 */
const KILO = 1000;

/**
 * First character index, where a slice begins.
 * @hime5 fumx.units.start
 */
const START = 0;

/**
 * Matches a note name with octave and an optional cents offset, such as C4+20c.
 * @hime5 fumx.units.pitch
 */
const PITCH = /^(?<name>[A-G](?:##|#|bb|b)?-?\d)(?<cents>[+-]\d+)?c?$/u;

/**
 * Matches two amounts separated by a colon, such as 4:1.
 * @hime5 fumx.units.ratio
 */
const RATIO = /^(?<left>[\d.]+):(?<right>[\d.]+)$/u;

/**
 * Matches a signed decimal number split into sign, whole part and fraction.
 * @hime5 fumx.units.decimal
 */
const DECIMAL = /^(?<sign>[+-]?)(?<whole>\d+)(?:\.(?<fraction>\d+))?$/u;

/**
 * Digit used to pad a moved decimal point and to stand in for a missing whole part.
 * @hime5 fumx.units.zero
 */
const ZERO = "0";

/** Drops a unit suffix from written amount text. */
const textBefore =
  (suffix: string) =>
  (text: string): string =>
    Str.slice(START, Str.length(text) - Str.length(suffix))(text);

/** Reads the number in front of a unit suffix. */
const amountBefore =
  (suffix: string) =>
  (text: string): number =>
    Number(textBefore(suffix)(text));

/**
 * Divides a decimal by a power of ten by moving its point in the digits, avoiding floating-point
 * error.
 */
const pointMoved =
  (places: number) =>
  (text: string): number =>
    pipe(
      groupsOf(DECIMAL)(text),
      Option.map(({ sign = "", whole = ZERO, fraction = "" }) => {
        const digits = `${whole}${fraction}`;
        const point = Str.length(whole) - places;
        if (point <= START) {
          return Number(`${sign}0.${Str.repeat(-point)(ZERO)}${digits}`);
        }
        return Number(`${sign}${Str.slice(START, point)(digits)}.${Str.slice(point)(digits)}`);
      }),
      Option.getOrElse(() => Number.NaN),
    );

/**
 * Decimal places between milliseconds and seconds.
 * @hime5 fumx.units.milli-places
 */
const MILLI_PLACES = 3;

/**
 * Decimal places between a percentage and a fraction of one.
 * @hime5 fumx.units.percent-places
 */
const PERCENT_PLACES = 2;

/** Reads a time written in ms. */
export const millisecondsOf = amountBefore("ms");

/** Reads a time written in ms as exact seconds. */
export const secondsOf = (text: string): number => pointMoved(MILLI_PLACES)(textBefore("ms")(text));

/** Reads a level written in dB. */
export const decibelsOf = amountBefore("dB");

/** Reads a transposition written in st. */
export const semitonesOf = amountBefore("st");

/** Reads a tempo written in bpm. */
export const bpmOf = amountBefore("bpm");

/** Reads a length written in bars. */
export const barsOf = amountBefore("bar");

/** Reads a repeat count written with a leading x. */
export const countOf = (text: string): number => Number(Str.slice(Str.length("x"))(text));

/** Reads a percentage as written, without scaling. */
export const percentOf = amountBefore("%");

/** Reads a percentage as an exact fraction of one. */
export const shareOf = (text: string): number => pointMoved(PERCENT_PLACES)(textBefore("%")(text));

/** Reads a frequency written in Hz or kHz as hertz. */
export const hertzOf = (text: string): number => {
  if (Str.endsWith("kHz")(text)) {
    return amountBefore("kHz")(text) * KILO;
  }
  return amountBefore("Hz")(text);
};

/** Two amounts written as left:right, such as a compressor ratio. */
export interface Ratio {
  readonly left: number;
  readonly right: number;
}

/** Reads two amounts written as left:right, or nothing when the text is not a ratio. */
export const ratioOf = (text: string): Option.Option<Ratio> =>
  pipe(
    groupsOf(RATIO)(text),
    Option.flatMap(({ left, right }) =>
      Option.all({ left: Option.fromNullishOr(left), right: Option.fromNullishOr(right) }),
    ),
    Option.map(({ left, right }) => ({ left: Number(left), right: Number(right) })),
  );

/** Note as a MIDI number with a fine offset in cents. */
export interface Pitch {
  readonly midi: number;
  readonly cents: number;
}

/** Reads a note name with optional cents into a MIDI number, or nothing when it is not a note. */
export const pitchOf = (text: string): Option.Option<Pitch> =>
  pipe(
    groupsOf(PITCH)(text),
    Option.flatMap(({ name, cents }) =>
      pipe(
        Option.fromNullishOr(name),
        Option.flatMap((noteName) => Option.fromNullishOr(Note.midi(noteName))),
        Option.map((midi) => ({ midi, cents: Number(cents ?? "0") })),
      ),
    ),
  );
