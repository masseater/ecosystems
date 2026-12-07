import { Array as Arr, Effect, Record as Rec, pipe } from "effect";

import type { Song } from "#/song/index.ts";

import { readSong } from "./read-song.ts";
import type { SongFiles } from "./read-song.ts";

/**
 * Song preamble shared by test songs, declaring a kit, instruments, a sample, a bus and tracks with
 * every kind of setting.
 * @hime5 fumx.test.read-song.header
 */
export const header = `song "two five one"

kit studio {
  kick  "kick.flac"
  snare "snare.flac" gain -3dB
  hat   "hat.flac"
}
instrument keys sample "keys.flac" root C4
instrument bass sample "bass.flac" root C2
sample break "break.flac" slices 16

bus room fx [reverb ir "room.flac" mix 30%]

track drums kit studio
track keys  instrument keys role harmony fx [chorus 3ms 0.5Hz 40%] send room 20%
track bass  instrument bass role bass volume -4.5dB pan -20% mute
track loop  audio
`;

/**
 * Four-bar ii-V-I progression exercising chords, ties, rests, section and mark on a valid song.
 * @hime5 fumx.test.read-song.two-five-one
 */
export const twoFiveOne = `${header}
bar meter 4/4 tempo 120bpm section verse mark "start" {
  drums: kick 1/4, snare 1/4, kick 1/4, snare 1/4
  drums: hat 1/8, hat 1/8, hat 1/8, hat 1/8, hat 1/8, hat 1/8, hat 1/8, hat 1/8
  keys:  [D4 F4 A4 C5] 1/1
  bass:  D2 1/2, A1 1/2
}
bar {
  drums: kick 1/4, snare 1/4, kick 1/4, snare 1/4
  keys:  [D4 F4 G4 B4] 1/1
  bass:  G1 1/2, D2 1/2
}
bar {
  keys:  [E4 G4 B4 C5] 1/1 tie
  bass:  C2 1/1
}
bar {
  keys:  [E4 G4 B4 C5] 1/2, rest 1/2
  bass:  C2 1/2, rest 1/2
}
`;

/**
 * Song in odd meters with grouped beats, a tuplet and sample slices, checking non-4/4 timing.
 * @hime5 fumx.test.read-song.odd-meter
 */
export const oddMeter = `${header}
bar meter 7/8 (2+2+3) tempo 150bpm {
  drums: kick 1/4, kick 1/4, snare 3/8
  bass:  tuplet 3:2 { C2 1/8, D2 1/8, E2 1/8 }, F2 1/4, G2 3/8
}
bar meter 5/4 (3+2) {
  loop:  break.slice(0) 1/4, break.slice(3) 1/4 reverse, stutter 1/4 every 1/32 x8, rest 1/2
}
`;

/**
 * Wraps one track line in a single 4/4 bar after the shared preamble, to test one line in
 * isolation.
 */
export const withLine = (line: string): string => `${header}
bar meter 4/4 tempo 120bpm {
${line}
}
`;

/**
 * Path of the main song file that tests read from.
 * @hime5 fumx.test.read-song.entry
 */
export const ENTRY = "/songs/main.fumx";

/** In-memory song files from a path-to-text map, failing a read with the missing path. */
export const filesOf = (files: Readonly<Record<string, string>>): SongFiles<string> => ({
  path: ENTRY,
  read: (path) => Effect.fromOption(Rec.get(files, path)).pipe(Effect.mapError(() => path)),
});

/**
 * Library file content declaring a kit, instrument, bus and track for import tests.
 * @hime5 fumx.test.read-song.library
 */
export const library = `kit studio {
  kick "kick.flac"
}
instrument keys sample "keys.flac" root C4
bus room fx [reverb ir "room.flac" mix 30%]
track keys instrument keys role harmony send room 20%
`;

/**
 * Song that imports the given names from the library file, for checking imports resolve or fail.
 */
export const importing = (names: string): string => `import { ${names} } from "../lib/kit.fumx"
song "imported"
track drums kit studio
bar meter 4/4 tempo 120bpm {
  drums: kick 1/1
  keys:  C4 1/1
}
`;

/** Reads a song from files and returns its diagnostics, empty when the song is valid. */
export const messagesIn = (files: SongFiles<string>): Effect.Effect<readonly string[]> =>
  readSong(files).pipe(
    Effect.map((source) => {
      if (source.status === "valid") {
        return [];
      }
      return pipe(
        source.issues,
        Arr.map((issue) => issue.message),
      );
    }),
  );

/**
 * Reads a song from files and returns it, failing the test with the diagnostics when it is invalid.
 */
export const songIn = (files: SongFiles<string>): Effect.Effect<Song> =>
  readSong(files).pipe(
    Effect.map((source) => {
      if (source.status === "invalid") {
        throw new Error(
          pipe(
            source.issues,
            Arr.map((issue) => issue.message),
            Arr.join("\n"),
          ),
        );
      }
      return source.song;
    }),
  );

/** Diagnostics of a single-file song given as text. */
export const messagesOf = (text: string): Effect.Effect<readonly string[]> =>
  messagesIn(filesOf({ [ENTRY]: text }));

/** Reads a single-file song given as text, failing the test when it is invalid. */
export const validSong = (text: string): Effect.Effect<Song> => songIn(filesOf({ [ENTRY]: text }));
