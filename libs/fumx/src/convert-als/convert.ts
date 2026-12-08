import { Effect } from "effect";

import { writeFumx } from "#/timeline/index.ts";
import type { Written } from "#/timeline/index.ts";

import { readAlsDocument } from "./live-set.ts";
import { timelineOf } from "./timeline.ts";

/** Ableton Live Set to convert: its raw bytes and the title to give the song. */
export interface LiveSetFile {
  readonly bytes: Uint8Array;
  readonly title: string;
}

/** Song written from a Live Set, with the count of notes that did not fit the tick grid. */
export interface Fumx extends Written {
  readonly offGrid: number;
}

/** Converts an Ableton Live Set into fumx text, tracing the conversion steps. */
export const alsToFumx = Effect.fn("alsToFumx")(function* convert(input: LiveSetFile) {
  const document = yield* readAlsDocument(input.bytes);
  const timeline = yield* Effect.sync(() => timelineOf(document.Ableton.LiveSet)).pipe(
    Effect.withSpan("timelineOf"),
  );
  const written = yield* Effect.sync(() => writeFumx({ timeline, title: input.title })).pipe(
    Effect.withSpan("writeFumx"),
  );
  yield* Effect.annotateCurrentSpan({
    creator: document.Ableton.Creator ?? "",
    parts: written.plan.parts.length,
    bars: written.bars.length,
  });
  const fumx: Fumx = { ...written, offGrid: timeline.offGrid };
  return fumx;
});
