import { Array as Arr, Effect, Record as Rec, pipe } from "effect";

import type { Song } from "#/song/index.ts";

import { readSong } from "./read-song.ts";
import type { SongFiles } from "./read-song.ts";

/** @hime5 fumx.test.read-song.header Song preamble shared by test songs, declaring a kit, instruments, a sample, a bus and tracks with every kind of setting. */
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

/** @hime5 fumx.test.read-song.two-five-one Four-bar ii-V-I progression exercising chords, ties, rests, section and mark on a valid song. */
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

/** @hime5 fumx.test.read-song.odd-meter Song in odd meters with grouped beats, a tuplet and sample slices, checking non-4/4 timing. */
export const oddMeter = `${header}
bar meter 7/8 (2+2+3) tempo 150bpm {
  drums: kick 1/4, kick 1/4, snare 3/8
  bass:  tuplet 3:2 { C2 1/8, D2 1/8, E2 1/8 }, F2 1/4, G2 3/8
}
bar meter 5/4 (3+2) {
  loop:  break.slice(0) 1/4, break.slice(3) 1/4 reverse, stutter 1/4 every 1/32 x8, rest 1/2
}
`;

export const withLine = (line: string): string => `${header}
bar meter 4/4 tempo 120bpm {
${line}
}
`;

/** @hime5 fumx.test.read-song.entry Path of the main song file that tests read from. */
export const ENTRY = "/songs/main.fumx";

export const filesOf = (files: Readonly<Record<string, string>>): SongFiles<string> => ({
  path: ENTRY,
  read: (path) => Effect.fromOption(Rec.get(files, path)).pipe(Effect.mapError(() => path)),
});

/** @hime5 fumx.test.read-song.library Library file content declaring a kit, instrument, bus and track for import tests. */
export const library = `kit studio {
  kick "kick.flac"
}
instrument keys sample "keys.flac" root C4
bus room fx [reverb ir "room.flac" mix 30%]
track keys instrument keys role harmony send room 20%
`;

export const importing = (names: string): string => `import { ${names} } from "../lib/kit.fumx"
song "imported"
track drums kit studio
bar meter 4/4 tempo 120bpm {
  drums: kick 1/1
  keys:  C4 1/1
}
`;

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

export const messagesOf = (text: string): Effect.Effect<readonly string[]> =>
  messagesIn(filesOf({ [ENTRY]: text }));

export const validSong = (text: string): Effect.Effect<Song> => songIn(filesOf({ [ENTRY]: text }));
