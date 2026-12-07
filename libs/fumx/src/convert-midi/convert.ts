import { Effect, Option, Schema, Predicate } from "effect";
import { parseMidi } from "midi-file";

import { writeFumx } from "#/timeline/index.ts";
import type { Written } from "#/timeline/index.ts";

import { timelineOf } from "./timeline.ts";

/** Alias of the tagged error constructor so the error class below can be declared through it. */
const taggedError = Schema.TaggedError;

export class UnreadableMidi extends taggedError<
  UnreadableMidi,
  { readonly brand: unique symbol }
>()("UnreadableMidi", { message: Schema.String }, { identifier: "UnreadableMidi" }) {}

/** Raw bytes of a Standard MIDI File with the title to use when the file names none. */
export interface MidiFile {
  readonly bytes: Uint8Array;
  readonly title: string;
}

/** Written song text converted from MIDI, with the count of events that fell between grid ticks. */
export interface Fumx extends Written {
  readonly offGrid: number;
}

/**
 * Parses a Standard MIDI File and writes it as fumx text, failing on unreadable files and SMPTE
 * time division.
 */
export const midiToFumx = Effect.fn("midiToFumx")(function* convert(input: MidiFile) {
  const midi = yield* Effect.try({
    try: () => parseMidi(input.bytes),
    catch: (cause) => UnreadableMidi.make({ message: String(cause) }),
  });
  if (Predicate.isUndefined(midi.header.ticksPerBeat)) {
    return yield* UnreadableMidi.make({ message: "SMPTE time division is not supported" });
  }
  const timeline = yield* Effect.sync(() => timelineOf(midi)).pipe(Effect.withSpan("timelineOf"));
  const written = yield* Effect.sync(() =>
    writeFumx({ timeline, title: Option.getOrElse(timeline.title, () => input.title) }),
  ).pipe(Effect.withSpan("writeFumx"));
  yield* Effect.annotateCurrentSpan({
    parts: written.plan.parts.length,
    bars: written.bars.length,
  });
  const fumx: Fumx = { ...written, offGrid: timeline.offGrid };
  return fumx;
});
