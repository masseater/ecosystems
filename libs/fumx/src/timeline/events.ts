import { Array as Arr, Order } from "effect";
import type { Option } from "effect";

import type { Controller, MixerParameter } from "#/song/index.ts";

/** Anything placed at a position in the song, measured in ticks from its start. */
export interface Timed {
  readonly tick: number;
}

/**
 * A sounding note read from MIDI, with its start and end ticks, pitch, attack velocity and release
 * velocity.
 */
export interface TimelineNote extends Timed {
  readonly end: number;
  readonly midi: number;
  readonly velocity: number;
  readonly release: number;
}

/** A controller, program, pressure or bend change that a part sends at one tick. */
export interface TimelineControl extends Timed {
  readonly controller: Controller;
  readonly value: number;
}

/** A lyric syllable or marker placed at a tick. */
export interface Text extends Timed {
  readonly text: string;
}

/**
 * Everything one MIDI track sends on one channel: its notes, controller changes, lyrics and
 * optional name and program.
 */
export interface Part {
  readonly track: number;
  readonly channel: number;
  readonly name: Option.Option<string>;
  readonly program: Option.Option<number>;
  readonly notes: readonly TimelineNote[];
  readonly controls: readonly TimelineControl[];
  readonly lyrics: readonly Text[];
}

/** A time signature change, such as 3/4, taking effect at a tick. */
export interface Meter extends Timed {
  readonly numerator: number;
  readonly denominator: number;
}

/**
 * A tempo set at a tick in microseconds per quarter note, optionally ramping toward a target tempo
 * until the next change.
 */
export interface TempoChange extends Timed {
  readonly microseconds: number;
  readonly target: Option.Option<number>;
}

/** Volume in decibels, stereo position and mute state of a track or bus on the mixer. */
export interface Level {
  readonly decibels: number;
  readonly pan: number;
  readonly muted: boolean;
}

/** How much of a track goes to an effect bus. */
export interface TrackSend {
  readonly bus: number;
  readonly amount: number;
}

/** A mixer control that an automation envelope can move over time. */
export type MixParameter = MixerParameter;

/** One point of an automation envelope, giving the parameter value at a tick. */
export interface MixPoint extends Timed {
  readonly value: number;
}

/** Automation of one mixer parameter over the song, as a list of points. */
export interface Envelope {
  readonly parameter: MixParameter;
  readonly points: readonly MixPoint[];
}

/** Mixer settings of one track: its level, sends to buses and automation envelopes. */
export interface TrackMix {
  readonly level: Level;
  readonly sends: readonly TrackSend[];
  readonly envelopes: readonly Envelope[];
}

/** An effect bus on the mixer with its optional name and level. */
export interface BusMix {
  readonly name: Option.Option<string>;
  readonly level: Level;
}

/** Mixer state of the whole song: settings for each track by number, and the effect buses. */
export interface Mix {
  readonly tracks: ReadonlyMap<number, TrackMix>;
  readonly buses: readonly BusMix[];
}

/**
 * Empty mixer state used when the source holds no mixer settings, so every track gets the defaults.
 * @hime5 fumx.events.no-mix
 */
export const NO_MIX: Mix = { tracks: new Map(), buses: [] };

/** A song read from MIDI as flat timed events, before it is cut into bars and written as fumx. */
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

/** Ordering of timed events by their position in the song. */
const byTick = Order.mapInput(Order.Number, (timed: Timed) => timed.tick);

/** Returns timed events in song order without changing the input. */
export const sortedByTick = <Item extends Timed>(items: readonly Item[]): readonly Item[] =>
  Arr.sort(items, byTick);

/** Ordering of notes by start position, breaking ties by pitch from low to high. */
const byTickThenPitch = Order.combine(
  Order.mapInput(Order.Number, (note: TimelineNote) => note.tick),
  Order.mapInput(Order.Number, (note: TimelineNote) => note.midi),
);

/**
 * Returns notes in song order, lower pitches first among notes that start together, so output is
 * stable.
 */
export const sortedNotes = (notes: readonly TimelineNote[]): readonly TimelineNote[] =>
  Arr.sort(notes, byTickThenPitch);
