import { String as Str } from "effect";

/** @hime5 quinvaro.time.seconds-per-minute */
const SECONDS_PER_MINUTE = 60;

/** @hime5 quinvaro.time.start */
const START = 0;

/** @hime5 quinvaro.time.second-digits */
const SECOND_DIGITS = 2;

/** @hime5 quinvaro.time.tenths-per-second */
const TENTHS = 10;

/** @hime5 quinvaro.time.tenth-digits */
const TENTH_DIGITS = 1;

const whole = (seconds: number): number => Math.max(Math.floor(seconds), START);

export const clock = (seconds: number): string => {
  const total = whole(seconds);
  const minutes = Math.floor(total / SECONDS_PER_MINUTE);
  return `${minutes}:${Str.padStart(SECOND_DIGITS, "0")(String(total % SECONDS_PER_MINUTE))}`;
};

export const preciseClock = (seconds: number): string => {
  const tenths = Math.floor(Math.max(seconds, START) * TENTHS) % TENTHS;
  return `${clock(seconds)}.${Str.padStart(TENTH_DIGITS, "0")(String(tenths))}`;
};
