import { Array as Arr, Order } from "effect";
import type { Option } from "effect";

import type { Controller, MixerParameter } from "#/song/index.ts";

/** @hime5 fumx.events.timed */
export interface Timed {
  readonly tick: number;
}

/** @hime5 fumx.events.timeline-note */
export interface TimelineNote extends Timed {
  readonly end: number;
  readonly midi: number;
  readonly velocity: number;
  readonly release: number;
}

/** @hime5 fumx.events.timeline-control */
export interface TimelineControl extends Timed {
  readonly controller: Controller;
  readonly value: number;
}

/** @hime5 fumx.events.text */
export interface Text extends Timed {
  readonly text: string;
}

/** @hime5 fumx.events.part */
export interface Part {
  readonly track: number;
  readonly channel: number;
  readonly name: Option.Option<string>;
  readonly program: Option.Option<number>;
  readonly notes: readonly TimelineNote[];
  readonly controls: readonly TimelineControl[];
  readonly lyrics: readonly Text[];
}

/** @hime5 fumx.events.meter */
export interface Meter extends Timed {
  readonly numerator: number;
  readonly denominator: number;
}

/** @hime5 fumx.events.tempo-change */
export interface TempoChange extends Timed {
  readonly microseconds: number;
  readonly target: Option.Option<number>;
}

/** @hime5 fumx.events.level */
export interface Level {
  readonly decibels: number;
  readonly pan: number;
  readonly muted: boolean;
}

/** @hime5 fumx.events.track-send */
export interface TrackSend {
  readonly bus: number;
  readonly amount: number;
}

/** @hime5 fumx.events.mix-parameter */
export type MixParameter = MixerParameter;

/** @hime5 fumx.events.mix-point */
export interface MixPoint extends Timed {
  readonly value: number;
}

/** @hime5 fumx.events.envelope */
export interface Envelope {
  readonly parameter: MixParameter;
  readonly points: readonly MixPoint[];
}

/** @hime5 fumx.events.track-mix */
export interface TrackMix {
  readonly level: Level;
  readonly sends: readonly TrackSend[];
  readonly envelopes: readonly Envelope[];
}

/** @hime5 fumx.events.bus-mix */
export interface BusMix {
  readonly name: Option.Option<string>;
  readonly level: Level;
}

/** @hime5 fumx.events.mix */
export interface Mix {
  readonly tracks: ReadonlyMap<number, TrackMix>;
  readonly buses: readonly BusMix[];
}

/** @hime5 fumx.events.no-mix */
export const NO_MIX: Mix = { tracks: new Map(), buses: [] };

/** @hime5 fumx.events.timeline */
export interface Timeline {
  readonly title: Option.Option<string>;
  readonly end: number;
  readonly offGrid: number;
  readonly tempos: readonly TempoChange[];
  readonly meters: readonly Meter[];
  readonly markers: readonly Text[];
  readonly parts: readonly Part[];
  readonly mix: Mix;
}

const byTick = Order.mapInput(Order.Number, (timed: Timed) => timed.tick);

export const sortedByTick = <Item extends Timed>(items: readonly Item[]): readonly Item[] =>
  Arr.sort(items, byTick);

const byTickThenPitch = Order.combine(
  Order.mapInput(Order.Number, (note: TimelineNote) => note.tick),
  Order.mapInput(Order.Number, (note: TimelineNote) => note.midi),
);

export const sortedNotes = (notes: readonly TimelineNote[]): readonly TimelineNote[] =>
  Arr.sort(notes, byTickThenPitch);
