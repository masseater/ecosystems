import type { MidiEvent } from "midi-file";

export type ChannelEvent = Extract<MidiEvent, { readonly channel: number }>;

/** @hime5 fumx.placed.placed-event */
export interface PlacedEvent {
  readonly tick: number;
  readonly event: ChannelEvent;
}
