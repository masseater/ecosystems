import { Array as Arr, pipe } from "effect";

import type { Bar, Song } from "#/index.ts";
import { TICKS_PER_WHOLE } from "#/index.ts";

/**
 * Seconds in a minute, used to convert beats per minute into seconds per tick.
 * @hime5 fumx.time.seconds-per-minute
 */
const SECONDS_PER_MINUTE = 60;

/**
 * Quarter notes in a whole note, since tempo is counted in quarter-note beats.
 * @hime5 fumx.time.quarters-per-whole
 */
const QUARTERS_PER_WHOLE = 4;

/**
 * Starting elapsed time before any tempo segment is counted.
 * @hime5 fumx.time.zero-seconds
 */
const NONE = 0;

/** Stretch of ticks played at one constant tempo. */
interface Segment {
  readonly start: number;
  readonly end: number;
  readonly bpm: number;
}

/**
 * Splits a bar into its constant-tempo stretches, using its tempo steps when it changes tempo
 * inside the bar.
 */
const segmentsIn = (bar: Bar): readonly Segment[] =>
  Arr.match(bar.tempoSteps, {
    onEmpty: () => [{ start: bar.start, end: bar.start + bar.length, bpm: bar.tempo.bpm }],
    onNonEmpty: (steps) =>
      pipe(
        steps,
        Arr.map((step) => ({
          start: bar.start + step.offset,
          end: bar.start + step.offset + step.length,
          bpm: step.bpm,
        })),
      ),
  });

/** Duration of one tick at a given tempo. */
const secondsPerTick = (bpm: number): number =>
  (SECONDS_PER_MINUTE * QUARTERS_PER_WHOLE) / (bpm * TICKS_PER_WHOLE);

/**
 * Builds a function that converts a tick position into elapsed seconds, following every tempo
 * change in the song.
 */
export const clockOf = (song: Song): ((tick: number) => number) => {
  const segments = pipe(song.bars, Arr.flatMap(segmentsIn));
  return (tick) => {
    let seconds = NONE;
    for (const segment of segments) {
      if (segment.start < tick) {
        seconds += (Math.min(tick, segment.end) - segment.start) * secondsPerTick(segment.bpm);
      }
    }
    return seconds;
  };
};
