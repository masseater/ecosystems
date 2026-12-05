import { Effect, Schema } from "effect";

import { soundingsOf } from "#/app/analysis.ts";
import { readSong } from "#/app/index.ts";
import { progressionOf } from "#/app/presets/shared/lib/degrees.ts";
import { mixFactsOf } from "#/app/presets/shared/lib/mix-facts.ts";

import type { StyleSong } from "./habits.ts";

const taggedError = Schema.TaggedError;

export class UnreadableSong extends taggedError<
  UnreadableSong,
  { readonly brand: unique symbol }
>()("UnreadableSong", { message: Schema.String }, { identifier: "UnreadableSong" }) {}

export interface SongText {
  readonly name: string;
  readonly text: string;
}

export const styleSongFromText = Effect.fn("styleSongFromText")(function* styleSongFromText({
  name,
  text,
}: SongText) {
  const source = yield* readSong({ path: `/${name}.fumx`, read: () => Effect.succeed(text) });
  if (source.status === "invalid") {
    return yield* UnreadableSong.make({ message: `${name} is not a song fumx can read` });
  }
  const soundings = soundingsOf(source.song);
  const song: StyleSong = {
    name,
    steps: progressionOf(soundings)(source.song),
    mix: mixFactsOf(soundings)(source.song),
  };
  return song;
});
