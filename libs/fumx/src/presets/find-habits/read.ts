import { Effect, Schema } from "effect";

import { soundingsOf } from "#/analysis.ts";
import { readSong } from "#/index.ts";
import { progressionOf } from "#/presets/degrees.ts";
import { mixFactsOf } from "#/presets/mix-facts.ts";

import type { StyleSong } from "./habits.ts";

/** Schema constructor that the unreadable song error extends. */
const taggedError = Schema.TaggedError;

export class UnreadableSong extends taggedError<
  UnreadableSong,
  { readonly brand: unique symbol }
>()("UnreadableSong", { message: Schema.String }, { identifier: "UnreadableSong" }) {}

/** Name and fumx source of a song to learn habits from. */
export interface SongText {
  readonly name: string;
  readonly text: string;
}

/** Reads fumx source into the chord steps and mix facts that habit finding compares. */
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
