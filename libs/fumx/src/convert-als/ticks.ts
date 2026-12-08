import type { From } from "#/from.ts";
import { TICKS_PER_WHOLE } from "#/ticks.ts";

/** @hime5 fumx.ticks.quarters-per-whole */
const QUARTERS_PER_WHOLE = 4;

/** @hime5 fumx.ticks.ticks-per-beat */
const TICKS_PER_BEAT = TICKS_PER_WHOLE / QUARTERS_PER_WHOLE;

/** @hime5 fumx.ticks.tick */
export interface Tick {
  readonly tick: number;
  readonly exact: boolean;
}

export const tickOf: From<number, Tick> = (beat) => {
  const exact = beat * TICKS_PER_BEAT;
  return { tick: Math.round(exact), exact: Number.isInteger(exact) };
};
