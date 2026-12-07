import { String as Str } from "effect";

/**
 * Seconds counted before the minute digit rolls over.
 * @hime5 desktop-shell.clock.seconds-per-minute
 */
const SECONDS_PER_MINUTE = 60;

/**
 * Earliest time shown, so negative positions display as zero.
 * @hime5 desktop-shell.clock.start
 */
const START = 0;

/**
 * Width the seconds part is zero padded to.
 * @hime5 desktop-shell.clock.seconds-width
 */
const CLOCK_DIGITS = 2;

/**
 * Fractions a second is split into for the precise display.
 * @hime5 desktop-shell.clock.tenths-per-second
 */
const TENTHS = 10;

/**
 * Width of the fraction shown after the seconds.
 * @hime5 desktop-shell.clock.tenth-width
 */
const TENTH_DIGITS = 1;

/** Rounds a playback time down to full seconds, never below zero. */
const whole = (seconds: number): number => Math.max(Math.floor(seconds), START);

/** Formats a playback time as minutes and seconds for the player. */
export const clock = (seconds: number): string => {
  const total = whole(seconds);
  const minutes = Math.floor(total / SECONDS_PER_MINUTE);
  return `${minutes}:${Str.padStart(CLOCK_DIGITS, "0")(String(total % SECONDS_PER_MINUTE))}`;
};

/** Formats a playback time with tenths of a second, for precise range edges. */
export const preciseClock = (seconds: number): string => {
  const tenths = Math.floor(Math.max(seconds, START) * TENTHS) % TENTHS;
  return `${clock(seconds)}.${Str.padStart(TENTH_DIGITS, "0")(String(tenths))}`;
};
