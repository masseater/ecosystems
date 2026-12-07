import { Effect } from "effect";

import { alsToFumx } from "#/convert-als/index.ts";
import type { LiveSetFile } from "#/convert-als/index.ts";

import { roundTrip } from "./round-trip.ts";

/** An Ableton Live Set file with the path its .fumx output is written to. */
export interface LiveSetSource extends LiveSetFile {
  readonly path: string;
}

/** Converts a Live Set into .fumx text and checks that reading it back reproduces every event. */
export const convertLiveSetFile = Effect.fn("convertLiveSetFile")(function* convert(
  source: LiveSetSource,
) {
  const fumx = yield* alsToFumx(source);
  return yield* roundTrip(source.path, fumx);
});
