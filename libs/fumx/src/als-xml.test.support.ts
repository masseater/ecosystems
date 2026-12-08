import { Option, String as Str, pipe } from "effect";

/**
 * Time Live stores for the first automation event, which holds the value before the song begins.
 * @hime5 fumx.test.als-xml.song-start
 */
const SONG_START = -63_072_000;

/**
 * Start of a text and id of the first event.
 * @hime5 fumx.test.als-xml.first
 */
export const FIRST = 0;

/** Text to search, what to find in it and where to start. */
export type Search = Readonly<{ text: string; search: string; from: number }>;

/**
 * Finds where a fragment occurs in the template from a position, failing the test when it is
 * missing.
 */
export const indexIn = ({ text, search, from }: Search): number =>
  pipe(
    text,
    Str.slice(from),
    Str.indexOf(search),
    Option.map((found) => found + from),
    Option.getOrThrowWith(() => new Error(`The template has no ${search}`)),
  );

/** Beat and event id of an automation event. */
export type Timed = Readonly<{ beat: number; id: number }>;

/** Time to store for an automation event, moving the first one before the song start. */
export const timeOf = ({ beat, id }: Timed): number => {
  if (id === FIRST) {
    return SONG_START;
  }
  return beat;
};
