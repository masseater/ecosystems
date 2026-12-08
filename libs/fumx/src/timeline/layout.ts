import { Array as Arr, Option, pipe } from "effect";

import type { From } from "#/from.ts";
import { TICKS_PER_WHOLE, fractionOf } from "#/ticks.ts";

import type { Meter, TempoChange, Text, Timeline } from "./events.ts";
import { bpmOf, microsecondsOf } from "./tempo-units.ts";

/**
 * Zero, used as the start of the first bar and the fewest decimals tried for a tempo.
 * @hime5 fumx.layout.none
 */
const NONE = 0;

/**
 * Step to the following tempo point within a bar.
 * @hime5 fumx.layout.next
 */
const NEXT = 1;

/**
 * Beat count and beat unit of the default 4/4 meter.
 * @hime5 fumx.layout.quarter
 */
const QUARTER = 4;

/**
 * Meter assumed before the song sets one, 4/4 as in standard MIDI.
 * @hime5 fumx.layout.default-meter
 */
const DEFAULT_METER = { numerator: QUARTER, denominator: QUARTER };

/**
 * Tempo assumed before the song sets one, 120 bpm as in standard MIDI.
 * @hime5 fumx.layout.default-microseconds
 */
const DEFAULT_MICROSECONDS = 500_000;

/**
 * Most decimals tried when writing a tempo as the shortest bpm that converts back to the same MIDI
 * value.
 * @hime5 fumx.layout.max-decimals
 */
const MAX_DECIMALS = 9;

/** A stretch of a bar at one tempo or one ramp, with its offset and length in the bar. */
export interface LaidTempo {
  readonly offset: number;
  readonly length: number;
  readonly microseconds: number;
  readonly target: Option.Option<number>;
}

/** A stretch of the song given by its start tick and length. */
export interface Span {
  readonly start: number;
  readonly length: number;
}

/** One bar of the written song with its meter text, tempo steps and markers. */
export interface LaidBar extends Span {
  readonly meter: string;
  readonly tempo: readonly LaidTempo[];
  readonly marks: readonly string[];
}

/** A meter's beat count and beat unit. */
interface Signature {
  readonly numerator: number;
  readonly denominator: number;
}

/** Tick where a stretch of the song ends. */
export const endOfSpan: From<Span, number> = (span) => span.start + span.length;

/** Finds the last timed item at or before a tick, the one in effect there. */
const latestAt =
  (tick: number) =>
  <Item extends { readonly tick: number }>(items: readonly Item[]): Option.Option<Item> =>
    pipe(
      items,
      Arr.filter((item) => item.tick <= tick),
      Arr.last,
    );

/** Length in ticks of a full bar in a meter. */
const lengthOf: From<Signature, number> = (signature) =>
  (TICKS_PER_WHOLE * signature.numerator) / signature.denominator;

/**
 * Writes a bar's meter as beats over unit, or as a plain length when a meter change cuts the bar
 * short.
 */
const meterText =
  (signature: Signature): From<number, string> =>
  (length) => {
    const beats = (length * signature.denominator) / TICKS_PER_WHOLE;
    if (Number.isInteger(beats)) {
      return `${String(beats)}/${String(signature.denominator)}`;
    }
    return fractionOf(length);
  };

/** A tempo change gliding to a target tempo until the next change. */
interface Ramp {
  readonly start: TempoChange;
  readonly end: number;
  readonly target: number;
}

/** Finds the ramp in progress at a tick, if any. */
const rampAt =
  (tempos: readonly TempoChange[]): From<number, Option.Option<Ramp>> =>
  (tick) =>
    pipe(
      latestAt(tick)(tempos),
      Option.flatMap((start) =>
        pipe(
          start.target,
          Option.flatMap((target) =>
            pipe(
              Arr.findFirst(tempos, (tempo) => tempo.tick > start.tick),
              Option.map((next) => ({ start, end: next.tick, target })),
            ),
          ),
        ),
      ),
    );

/** Tempo at a tick within a ramp, interpolated linearly in beats per minute. */
const interpolated =
  (ramp: Ramp): From<number, number> =>
  (tick) => {
    const from = bpmOf(ramp.start.microseconds);
    const to = bpmOf(ramp.target);
    const share = (tick - ramp.start.tick) / (ramp.end - ramp.start.tick);
    return microsecondsOf(from + (to - from) * share);
  };

/** Tempo a ramp in progress at one tick reaches at another, if a ramp is in progress. */
const rampedAt =
  (tempos: readonly TempoChange[]) =>
  (tick: number, at: number): Option.Option<number> =>
    pipe(
      rampAt(tempos)(tick),
      Option.map((ramp) => interpolated(ramp)(at)),
    );

/** Tempo set by the last change at or before a tick, or the MIDI default before any. */
const steadyAt =
  (tempos: readonly TempoChange[]): From<number, number> =>
  (tick) =>
    pipe(
      latestAt(tick)(tempos),
      Option.match({
        onNone: () => DEFAULT_MICROSECONDS,
        onSome: (tempo) => tempo.microseconds,
      }),
    );

/** Tempo actually in effect at a tick, accounting for a ramp in progress. */
const tempoAt =
  (tempos: readonly TempoChange[]): From<number, number> =>
  (tick) =>
    Option.getOrElse(rampedAt(tempos)(tick, tick), () => steadyAt(tempos)(tick));

/** Splits a bar at each tempo change inside it into steps with their tempo and ramp target. */
const tempoStepsOf =
  (tempos: readonly TempoChange[]): From<Span, readonly LaidTempo[]> =>
  (bar) => {
    const end = endOfSpan(bar);
    const points = [
      bar.start,
      ...pipe(
        tempos,
        Arr.filter((tempo) => tempo.tick > bar.start && tempo.tick < end),
        Arr.map((tempo) => tempo.tick),
        Arr.dedupe,
      ),
    ];
    return pipe(
      points,
      Arr.map((tick, index) => {
        const stepEnd = Option.getOrElse(Arr.get(points, index + NEXT), () => end);
        return {
          offset: tick - bar.start,
          length: stepEnd - tick,
          microseconds: tempoAt(tempos)(tick),
          target: rampedAt(tempos)(tick, stepEnd),
        };
      }),
    );
  };

/** Marker texts that fall inside a bar. */
const marksOf =
  (markers: readonly Text[]): From<Span, readonly string[]> =>
  (bar) =>
    pipe(
      markers,
      Arr.filter((marker) => marker.tick >= bar.start && marker.tick < endOfSpan(bar)),
      Arr.map((marker) => marker.text),
    );

/** The bar starting at a tick, cut short where the next meter change begins. */
const spanAt =
  (meters: readonly Meter[]): From<number, Span & { readonly signature: Signature }> =>
  (start) => {
    const signature = Option.getOrElse(latestAt(start)(meters), () => DEFAULT_METER);
    const full = start + lengthOf(signature);
    const end = pipe(
      Arr.findFirst(meters, (meter) => meter.tick > start),
      Option.match({ onNone: () => full, onSome: (meter) => Math.min(meter.tick, full) }),
    );
    return { start, length: end - start, signature };
  };

/**
 * Cuts a timeline into bars following its meter changes, with each bar's tempo and markers, up to
 * the song's end.
 */
export const barsOf: From<Timeline, readonly LaidBar[]> = (timeline) =>
  Arr.unfold({ start: NONE, first: true }, (cursor) => {
    if (!cursor.first && cursor.start >= timeline.end) {
      return Option.none();
    }
    const span = spanAt(timeline.meters)(cursor.start);
    const bar: LaidBar = {
      start: span.start,
      length: span.length,
      meter: meterText(span.signature)(span.length),
      tempo: tempoStepsOf(timeline.tempos)(span),
      marks: marksOf(timeline.markers)(span),
    };
    return Option.some([bar, { start: endOfSpan(span), first: false }] as const);
  });

/** Writes a MIDI tempo as the shortest bpm number that converts back to exactly the same value. */
export const bpmText: From<number, string> = (microseconds) => {
  const exact = bpmOf(microseconds);
  const text = pipe(
    Arr.range(NONE, MAX_DECIMALS),
    Arr.map((decimals) => String(Number(exact.toFixed(decimals)))),
    Arr.findFirst((candidate) => microsecondsOf(Number(candidate)) === microseconds),
    Option.getOrElse(() => String(exact)),
  );
  return `${text}bpm`;
};
