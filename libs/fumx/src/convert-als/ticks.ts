import type { From } from "#/from.ts";
import { TICKS_PER_WHOLE } from "#/ticks.ts";

/** @hime5 fumx.ticks.quarters-per-whole Quarter notes in a whole note, since Ableton Live counts time in quarter-note beats. */
const QUARTERS_PER_WHOLE = 4;

/** @hime5 fumx.ticks.ticks-per-beat Resolution of one Ableton beat in fumx ticks, used to convert Live set times. */
const TICKS_PER_BEAT = TICKS_PER_WHOLE / QUARTERS_PER_WHOLE;

export interface Tick {
  readonly tick: number;
  readonly exact: boolean;
}

export const tickOf: From<number, Tick> = (beat) => {
  const exact = beat * TICKS_PER_BEAT;
  return { tick: Math.round(exact), exact: Number.isInteger(exact) };
};
