import type { MidiEvent } from "midi-file";

/** A MIDI event addressed to a channel, such as a note, controller or pitch bend. */
export type ChannelEvent = Extract<MidiEvent, { readonly channel: number }>;

/** A channel event with its absolute position in ticks from the start of the song. */
export interface PlacedEvent {
  readonly tick: number;
  readonly event: ChannelEvent;
}
