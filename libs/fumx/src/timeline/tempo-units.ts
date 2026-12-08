import type { From } from "#/from.ts";

/**
 * Microseconds in one minute, the factor between MIDI tempo in microseconds per quarter note and
 * beats per minute.
 * @hime5 fumx.tempo-units.microseconds-per-minute
 */
const MICROSECONDS_PER_MINUTE = 60_000_000;

/** Converts a MIDI tempo in microseconds per quarter note to beats per minute. */
export const bpmOf: From<number, number> = (microseconds) => MICROSECONDS_PER_MINUTE / microseconds;

/** Converts beats per minute to the nearest whole MIDI tempo in microseconds per quarter note. */
export const microsecondsOf: From<number, number> = (bpm) =>
  Math.round(MICROSECONDS_PER_MINUTE / bpm);
