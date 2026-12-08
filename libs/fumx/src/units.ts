import { groupsOf } from "@r_masseater/node-repo/text";
import { Option, String as Str, pipe } from "effect";
import { Note } from "tonal";

/** @hime5 fumx.units.kilo Factor that turns kilohertz into hertz. */
const KILO = 1000;

/** @hime5 fumx.units.start First character index, where a slice begins. */
const START = 0;

/** @hime5 fumx.units.pitch Matches a note name with octave and an optional cents offset, such as C4+20c. */
const PITCH = /^(?<name>[A-G](?:##|#|bb|b)?-?\d)(?<cents>[+-]\d+)?c?$/u;

/** @hime5 fumx.units.ratio Matches two amounts separated by a colon, such as 4:1. */
const RATIO = /^(?<left>[\d.]+):(?<right>[\d.]+)$/u;

/** @hime5 fumx.units.decimal Matches a signed decimal number split into sign, whole part and fraction. */
const DECIMAL = /^(?<sign>[+-]?)(?<whole>\d+)(?:\.(?<fraction>\d+))?$/u;

/** @hime5 fumx.units.zero Digit used to pad a moved decimal point and to stand in for a missing whole part. */
const ZERO = "0";

const textBefore =
  (suffix: string) =>
  (text: string): string =>
    Str.slice(START, Str.length(text) - Str.length(suffix))(text);

const amountBefore =
  (suffix: string) =>
  (text: string): number =>
    Number(textBefore(suffix)(text));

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

/** @hime5 fumx.units.milli-places Decimal places between milliseconds and seconds. */
const MILLI_PLACES = 3;

/** @hime5 fumx.units.percent-places Decimal places between a percentage and a fraction of one. */
const PERCENT_PLACES = 2;

export const millisecondsOf = amountBefore("ms");

export const secondsOf = (text: string): number => pointMoved(MILLI_PLACES)(textBefore("ms")(text));

export const decibelsOf = amountBefore("dB");

export const semitonesOf = amountBefore("st");

export const bpmOf = amountBefore("bpm");

export const barsOf = amountBefore("bar");

export const countOf = (text: string): number => Number(Str.slice(Str.length("x"))(text));

export const percentOf = amountBefore("%");

export const shareOf = (text: string): number => pointMoved(PERCENT_PLACES)(textBefore("%")(text));

export const hertzOf = (text: string): number => {
  if (Str.endsWith("kHz")(text)) {
    return amountBefore("kHz")(text) * KILO;
  }
  return amountBefore("Hz")(text);
};

export interface Ratio {
  readonly left: number;
  readonly right: number;
}

export const ratioOf = (text: string): Option.Option<Ratio> =>
  pipe(
    groupsOf(RATIO)(text),
    Option.flatMap(({ left, right }) =>
      Option.all({ left: Option.fromNullishOr(left), right: Option.fromNullishOr(right) }),
    ),
    Option.map(({ left, right }) => ({ left: Number(left), right: Number(right) })),
  );

export interface Pitch {
  readonly midi: number;
  readonly cents: number;
}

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
