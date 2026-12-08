import { String as Str } from "effect";

/** @hime5 desktop-shell.clock.seconds-per-minute Seconds counted before the minute digit rolls over. */
const SECONDS_PER_MINUTE = 60;

/** @hime5 desktop-shell.clock.start Earliest time shown, so negative positions display as zero. */
const START = 0;

/** @hime5 desktop-shell.clock.seconds-width Width the seconds part is zero padded to. */
const CLOCK_DIGITS = 2;

/** @hime5 desktop-shell.clock.tenths-per-second Fractions a second is split into for the precise display. */
const TENTHS = 10;

/** @hime5 desktop-shell.clock.tenth-width Width of the fraction shown after the seconds. */
const TENTH_DIGITS = 1;

const whole = (seconds: number): number => Math.max(Math.floor(seconds), START);

export const clock = (seconds: number): string => {
  const total = whole(seconds);
  const minutes = Math.floor(total / SECONDS_PER_MINUTE);
  return `${minutes}:${Str.padStart(CLOCK_DIGITS, "0")(String(total % SECONDS_PER_MINUTE))}`;
};

export const preciseClock = (seconds: number): string => {
  const tenths = Math.floor(Math.max(seconds, START) * TENTHS) % TENTHS;
  return `${clock(seconds)}.${Str.padStart(TENTH_DIGITS, "0")(String(tenths))}`;
};
