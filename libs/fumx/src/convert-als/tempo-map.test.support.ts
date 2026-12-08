import { Array as Arr, Number as Num, Option, pipe } from "effect";

import type { From } from "#/from.ts";

import type { TempoSegment } from "./tempo-map.ts";

/**
 * Turns beats per minute into seconds per beat.
 * @hime5 fumx.test.tempo-map.seconds-per-minute
 */
const SECONDS_PER_MINUTE = 60;

/**
 * Offset to the segment that follows, whose beat ends the current one.
 * @hime5 fumx.test.tempo-map.next
 */
const NEXT = 1;

/**
 * Time contributed by a segment that starts at or after the beat.
 * @hime5 fumx.test.tempo-map.none
 */
const NONE = 0;

/**
 * Time spent inside one tempo segment before a beat, integrating a linear tempo ramp when the
 * segment has a target.
 */
const secondsIn =
  (segments: readonly TempoSegment[], beat: number) =>
  (segment: TempoSegment, index: number): number => {
    const nextBeat = pipe(
      Arr.get(segments, index + NEXT),
      Option.map((next) => next.beat),
      Option.getOrElse(() => Number.POSITIVE_INFINITY),
    );
    if (beat <= segment.beat) {
      return NONE;
    }
    const end = Math.min(beat, nextBeat);
    return Option.match(segment.target, {
      onNone: () => (SECONDS_PER_MINUTE * (end - segment.beat)) / segment.bpm,
      onSome: (target) => {
        const slope = (target - segment.bpm) / (nextBeat - segment.beat);
        const reached = segment.bpm + slope * (end - segment.beat);
        return (SECONDS_PER_MINUTE / slope) * Math.log(reached / segment.bpm);
      },
    });
  };

/**
 * Reference clock time of a beat under a tempo map, computed independently to check the converter.
 */
export const secondsAt =
  (segments: readonly TempoSegment[]): From<number, number> =>
  (beat) =>
    pipe(segments, Arr.map(secondsIn(segments, beat)), Num.sumAll);
