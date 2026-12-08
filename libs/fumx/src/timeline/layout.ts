import { Array as Arr, Option, pipe } from "effect";

import type { From } from "#/from.ts";
import { TICKS_PER_WHOLE, fractionOf } from "#/ticks.ts";

import type { Meter, TempoChange, Text, Timeline } from "./events.ts";
import { bpmOf, microsecondsOf } from "./tempo-units.ts";

/** @hime5 fumx.layout.none Zero, used as the start of the first bar and the fewest decimals tried for a tempo. */
const NONE = 0;

/** @hime5 fumx.layout.next Step to the following tempo point within a bar. */
const NEXT = 1;

/** @hime5 fumx.layout.quarter Beat count and beat unit of the default 4/4 meter. */
const QUARTER = 4;

/** @hime5 fumx.layout.default-meter Meter assumed before the song sets one, 4/4 as in standard MIDI. */
const DEFAULT_METER = { numerator: QUARTER, denominator: QUARTER };

/** @hime5 fumx.layout.default-microseconds Tempo assumed before the song sets one, 120 bpm as in standard MIDI. */
const DEFAULT_MICROSECONDS = 500_000;

/** @hime5 fumx.layout.max-decimals Most decimals tried when writing a tempo as the shortest bpm that converts back to the same MIDI value. */
const MAX_DECIMALS = 9;

export interface LaidTempo {
  readonly offset: number;
  readonly length: number;
  readonly microseconds: number;
  readonly target: Option.Option<number>;
}

export interface Span {
  readonly start: number;
  readonly length: number;
}

export interface LaidBar extends Span {
  readonly meter: string;
  readonly tempo: readonly LaidTempo[];
  readonly marks: readonly string[];
}

interface Signature {
  readonly numerator: number;
  readonly denominator: number;
}

export const endOfSpan: From<Span, number> = (span) => span.start + span.length;

const latestAt =
  (tick: number) =>
  <Item extends { readonly tick: number }>(items: readonly Item[]): Option.Option<Item> =>
    pipe(
      items,
      Arr.filter((item) => item.tick <= tick),
      Arr.last,
    );

const lengthOf: From<Signature, number> = (signature) =>
  (TICKS_PER_WHOLE * signature.numerator) / signature.denominator;

const meterText =
  (signature: Signature): From<number, string> =>
  (length) => {
    const beats = (length * signature.denominator) / TICKS_PER_WHOLE;
    if (Number.isInteger(beats)) {
      return `${String(beats)}/${String(signature.denominator)}`;
    }
    return fractionOf(length);
  };

interface Ramp {
  readonly start: TempoChange;
  readonly end: number;
  readonly target: number;
}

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

const interpolated =
  (ramp: Ramp): From<number, number> =>
  (tick) => {
    const from = bpmOf(ramp.start.microseconds);
    const to = bpmOf(ramp.target);
    const share = (tick - ramp.start.tick) / (ramp.end - ramp.start.tick);
    return microsecondsOf(from + (to - from) * share);
  };

const rampedAt =
  (tempos: readonly TempoChange[]) =>
  (tick: number, at: number): Option.Option<number> =>
    pipe(
      rampAt(tempos)(tick),
      Option.map((ramp) => interpolated(ramp)(at)),
    );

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

const tempoAt =
  (tempos: readonly TempoChange[]): From<number, number> =>
  (tick) =>
    Option.getOrElse(rampedAt(tempos)(tick, tick), () => steadyAt(tempos)(tick));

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

const marksOf =
  (markers: readonly Text[]): From<Span, readonly string[]> =>
  (bar) =>
    pipe(
      markers,
      Arr.filter((marker) => marker.tick >= bar.start && marker.tick < endOfSpan(bar)),
      Arr.map((marker) => marker.text),
    );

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
