import type { From } from "#/from.ts";
import { TICKS_PER_WHOLE } from "#/ticks.ts";

/**
 * Quarter notes in a whole note, since Ableton Live counts time in quarter-note beats.
 * @hime5 fumx.ticks.quarters-per-whole
 */
const QUARTERS_PER_WHOLE = 4;

/**
 * Resolution of one Ableton beat in fumx ticks, used to convert Live set times.
 * @hime5 fumx.ticks.ticks-per-beat
 */
const TICKS_PER_BEAT = TICKS_PER_WHOLE / QUARTERS_PER_WHOLE;

/**
 * Position on the fumx grid converted from a Live beat, with whether it landed on the grid without
 * rounding.
 */
export interface Tick {
  readonly tick: number;
  readonly exact: boolean;
}

/**
 * Converts a Live set time in beats to the nearest fumx tick and records whether the conversion was
 * lossless.
 */
export const tickOf: From<number, Tick> = (beat) => {
  const exact = beat * TICKS_PER_BEAT;
  return { tick: Math.round(exact), exact: Number.isInteger(exact) };
};
