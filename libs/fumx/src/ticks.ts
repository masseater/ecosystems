import { groupsOf } from "@r_masseater/node-repo/text";
import { Option, pipe } from "effect";

/** @hime5 fumx.ticks.ticks-per-whole Resolution of song time, chosen so that common tuplets and fine grid divisions of a whole note land on whole ticks. */
export const TICKS_PER_WHOLE = 129_024_000;

/** @hime5 fumx.ticks.fraction-pattern Pattern of a note length written as numerator/denominator of a whole note. */
const FRACTION = /^(?<numerator>\d+)\/(?<denominator>\d+)$/u;

/** @hime5 fumx.ticks.zero Zero length, which ends the gcd recursion and prints as 0. */
const NONE = 0;

export interface Fraction {
  readonly numerator: number;
  readonly denominator: number;
}

const gcdOf = (left: number, right: number): number => {
  if (right === NONE) {
    return left;
  }
  return gcdOf(right, left % right);
};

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

export const ticksOf = (text: string): Option.Option<number> =>
  pipe(
    partsOf(text),
    Option.map(({ numerator, denominator }) => (TICKS_PER_WHOLE * numerator) / denominator),
    Option.filter(Number.isInteger),
  );

export const fractionOf = (ticks: number): string => {
  if (ticks === NONE) {
    return "0";
  }
  const divisor = gcdOf(ticks, TICKS_PER_WHOLE);
  return `${String(ticks / divisor)}/${String(TICKS_PER_WHOLE / divisor)}`;
};
