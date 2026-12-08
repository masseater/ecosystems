import { Effect } from "effect";

import { midiToFumx } from "#/convert-midi/index.ts";
import type { MidiFile } from "#/convert-midi/index.ts";

import { roundTrip } from "./round-trip.ts";

/** @hime5 fumx.midi-to-fumx.midi-source */
export interface MidiSource extends MidiFile {
  readonly path: string;
}

export const convertMidiFile = Effect.fn("convertMidiFile")(function* convert(source: MidiSource) {
  const fumx = yield* midiToFumx(source);
  return yield* roundTrip(source.path, fumx);
});
