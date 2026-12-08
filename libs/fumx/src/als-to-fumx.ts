import { Effect } from "effect";

import { alsToFumx } from "#/convert-als/index.ts";
import type { LiveSetFile } from "#/convert-als/index.ts";

import { roundTrip } from "./round-trip.ts";

/** @hime5 fumx.als-to-fumx.live-set-source */
export interface LiveSetSource extends LiveSetFile {
  readonly path: string;
}

export const convertLiveSetFile = Effect.fn("convertLiveSetFile")(function* convert(
  source: LiveSetSource,
) {
  const fumx = yield* alsToFumx(source);
  return yield* roundTrip(source.path, fumx);
});
