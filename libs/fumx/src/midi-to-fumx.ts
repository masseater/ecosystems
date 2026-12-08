import { Effect } from "effect";

import { midiToFumx } from "#/convert-midi/index.ts";
import type { MidiFile } from "#/convert-midi/index.ts";

import { roundTrip } from "./round-trip.ts";

/** MIDI file to convert, with the path the converted song is reported under. */
export interface MidiSource extends MidiFile {
  readonly path: string;
}

/**
 * Converts a MIDI file to fumx and reads the result back to check that it reproduces the MIDI
 * events.
 */
export const convertMidiFile = Effect.fn("convertMidiFile")(function* convert(source: MidiSource) {
  const fumx = yield* midiToFumx(source);
  return yield* roundTrip(source.path, fumx);
});
