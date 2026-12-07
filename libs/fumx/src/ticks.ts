import { groupsOf } from "@r_masseater/node-repo/text";
import { Option, pipe } from "effect";

/**
 * Resolution of song time, chosen so that common tuplets and fine grid divisions of a whole note
 * land on whole ticks.
 * @hime5 fumx.ticks.ticks-per-whole
 */
export const TICKS_PER_WHOLE = 129_024_000;

/**
 * Pattern of a note length written as numerator/denominator of a whole note.
 * @hime5 fumx.ticks.fraction-pattern
 */
const FRACTION = /^(?<numerator>\d+)\/(?<denominator>\d+)$/u;

/**
 * Zero length, which ends the gcd recursion and prints as 0.
 * @hime5 fumx.ticks.zero
 */
const NONE = 0;

/** A note length as a fraction of a whole note. */
export interface Fraction {
  readonly numerator: number;
  readonly denominator: number;
}

/** Greatest common divisor, used to reduce a tick count to lowest terms. */
const gcdOf = (left: number, right: number): number => {
  if (right === NONE) {
    return left;
  }
  return gcdOf(right, left % right);
};

/** Reads the numerator and denominator of a written note length. */
export const partsOf = (text: string): Option.Option<Fraction> =>
  pipe(
    groupsOf(FRACTION)(text),
    Option.flatMap(({ numerator, denominator }) =>
      Option.all({
        numerator: Option.fromNullishOr(numerator),
        denominator: Option.fromNullishOr(denominator),
      }),
    ),
    Option.map(({ numerator, denominator }) => ({
      numerator: Number(numerator),
      denominator: Number(denominator),
    })),
    Option.filter(({ denominator }) => denominator > NONE),
  );

/** Converts a written note length to ticks, failing when it is too fine to land on a whole tick. */
export const ticksOf = (text: string): Option.Option<number> =>
  pipe(
    partsOf(text),
    Option.map(({ numerator, denominator }) => (TICKS_PER_WHOLE * numerator) / denominator),
    Option.filter(Number.isInteger),
  );

/** Writes a tick count back as a reduced fraction of a whole note. */
export const fractionOf = (ticks: number): string => {
  if (ticks === NONE) {
    return "0";
  }
  const divisor = gcdOf(ticks, TICKS_PER_WHOLE);
  return `${String(ticks / divisor)}/${String(TICKS_PER_WHOLE / divisor)}`;
};
