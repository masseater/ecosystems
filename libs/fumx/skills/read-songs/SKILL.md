---
name: read-songs
description: Use when TypeScript code must load a .fumx song of @r_masseater/fumx as data, either at run time from disk, memory or a network, or by importing the song file through Vite or in a Node.js script started with node --import, and then work with its tracks, bars and notes, convert ticks to note values, or ask what the notes imply such as the key of a passage, the chord on each beat or the bars that repeat. Covers readSong and its read callback for songs that import other files, the valid and invalid results with their positioned issues, the Option and tick fields of the Song value, analyze, keyIn and chordsOf, the Vite plugin with its tsconfig settings, and the @r_masseater/fumx/register hook. Not for writing the song text or for lint rules.
---

# read-songs

`readSong` turns a song file and every file it imports into one `Song` value. It never fails: a song that does not read comes back as `status: "invalid"` with issues that carry the file, line and column.

## Setup

```ts
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { readSong } from "@r_masseater/fumx";
import type { Song } from "@r_masseater/fumx";
import { Effect } from "effect";

export const loadSong = async (file: string): Promise<Song> => {
  const source = await Effect.runPromise(
    readSong({
      path: resolve(file),
      read: (path) => Effect.tryPromise(() => readFile(path, "utf8")),
    }),
  );
  if (source.status === "invalid") {
    const lines = source.issues.map(
      (issue) => `${issue.path}:${String(issue.line)}:${String(issue.column)} ${issue.message}`,
    );
    throw new Error(lines.join("\n"));
  }
  return source.song;
};
```

## Core Patterns

### Give `read` every file, not only the entry

`readSong` calls `read` once for the entry and once for each file reached through `import { … } from "./other.fumx"`, with that file's absolute path resolved against the importing file. `read` must return the text of the path it is given. A failing `read` counts as a missing file: the entry gives `ファイルを読めません`, an import gives `../lib/sounds.fumx というファイルがありません`. Pass an absolute `path`, since relative imports resolve from it.

For songs held in memory, look the path up in a map:

```ts
import { readSong } from "@r_masseater/fumx";
import { Effect, Option } from "effect";

declare const mainText: string;
declare const soundsText: string;

const files: Readonly<Record<string, string>> = {
  "/songs/main.fumx": mainText,
  "/lib/sounds.fumx": soundsText,
};
const source = await Effect.runPromise(
  readSong({
    path: "/songs/main.fumx",
    read: (path) => Effect.fromOption(Option.fromNullishOr(files[path])),
  }),
);
```

### Branch on the result

```ts
if (source.status === "valid") {
  source.song; // the compiled song
}
source.outline; // names, spans and comments of the entry file, in both cases
```

Most issue messages are in Japanese (`lead の合計は 1/2 で、この小節の 3/4 に 1/4 足りません`); syntax and name resolution errors are in English. Show them with their `path:line:column`; do not translate or drop them.

### Read the Song value

- `song.tracks`: `name`, `source` (`kit`, `instrument` or `audio`), `role`, `mixer` (`volumeDecibels`, `pan`, `muted`).
- `song.bars`: `index` (from 1), `start` and `length` in ticks, `meter`, `tempo.bpm`, `section`, `mark`.
- `song.notes`: `track`, `bar`, `offset` (ticks from the bar's start), `start` (ticks from the song's start), `length`, `midi`, `spelling`, `velocity` (0–1), `gate`, `lyric`, `sourceLine`, `sourceColumn`. A tied note is one note whose `length` crosses the bar line.
- `song.hits` are kit hits (`voice`), `song.controls` are CC, bend, pressure and program changes, `song.automations` are mixer ramps.

Optional fields are Effect `Option`s, not `undefined`: `track.role`, `bar.section`, `bar.mark`, `note.lyric`, `song.groove`. Test them with `Option.exists(track.role, (role) => role === "melody")` or unwrap with `Option.getOrElse`.

Times are integer ticks: `TICKS_PER_WHOLE` (from `@r_masseater/fumx`) is a whole note, so a quarter note is `TICKS_PER_WHOLE / 4`. Seconds depend on the tempo of each bar.

### Ask what the notes imply

```ts
import { analyze, chordsOf, keyIn, soundingsOf } from "@r_masseater/fumx/analysis";

const report = analyze(song); // { bars, key, keys, chords, repeats }
const verseKey = keyIn(song)({ fromBar: 1, toBar: 8 }); // Option of { tonic, mode, correlation, … }
const chords = chordsOf(song); // [{ from: { bar, offset }, to, symbol: "CM/E", notes }]
const audible = soundingsOf(song); // notes of unmuted tracks, with role and source position
```

`analyze` gives the key of the whole song, one key per four-bar phrase, the chord on each beat and repeated bar ranges; `AnalysisSchema` encodes it to JSON. Chord symbols follow the spelling as written, so `E G C` is `CM/E`, not `Em#5`. Muted tracks do not count.

### Import a song at build time with Vite

```ts
// vite.config.ts
import { fumx } from "@r_masseater/fumx/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({ plugins: [fumx()] });
```

```ts
import { song } from "./songs/main.fumx";

const [drums, lead] = song.tracks; // names typed as literals: "drums", "lead"
```

The plugin compiles the song (following imports and watching them) and writes a declaration `main.d.fumx.ts` beside it. A song that does not read fails the build with its messages. For TypeScript to resolve the import, add to `tsconfig.json`:

```json
{
  "compilerOptions": { "allowArbitraryExtensions": true },
  "contentMappers": [{ "package": "@r_masseater/fumx", "extensions": [".fumx"] }]
}
```

The content mapper needs the optional peer `ts-content-mapper`.

### Import a song in a Node.js script without Vite

```sh
node --import @r_masseater/fumx/register script.ts
```

`@r_masseater/fumx/register` registers a module hook that compiles each imported `.fumx` file the same way as the Vite plugin, so `import { song } from "./songs/main.fumx"` in `script.ts` gives the same `song`. It writes no declaration file, so the `tsconfig.json` settings above are still what type-checks the import. A song that does not read makes the import throw an error that starts with the song's path.

## Common Mistakes

### HIGH: a `read` that ignores its path

Wrong:

```ts
readSong({ path: "/songs/main.fumx", read: () => Effect.succeed(mainText) });
```

This works only while the song imports nothing. With an `import`, the imported path is answered with the entry's text, and the song comes back invalid with issues such as `Could not resolve reference to Exportable named 'piano'`. Read the path that is passed in.

### HIGH: assuming `readSong` rejects on a bad song

`readSong` succeeds with `status: "invalid"`; code that only catches errors treats a broken song as valid and then reads `source.song`, which does not exist on that branch. Check `status` first.

### HIGH: comparing an Option field to a string

`track.role === "melody"` is a type error and always false at run time. Use `Option.exists(track.role, (role) => role === "melody")`.

### MEDIUM: using `note.line` as a file line

`note.line` is the index of the line inside its bar, from 0. The line in the file is `note.sourceLine`, and the column `note.sourceColumn`.

### MEDIUM: treating ticks as seconds or beats

`note.start` and `note.length` are ticks; divide by `TICKS_PER_WHOLE` for whole notes. `note.offset` is from the bar's start, `note.start` from the song's start.

## Completion

The code is done when it reads a song that imports another file, returns the expected values from it, and turns an invalid song into an error or result that shows each issue's `path:line:column message`.

## 出典

- [readSong](../../src/read-song/read-song.ts)
- [the Song schema](../../src/song/song.ts)
- [the note schema](../../src/song/events.ts)
- [import tests](../../src/read-song/imports.test.ts)
- [analysis](../../src/analyze-song/analysis.ts)
- [soundings](../../src/analyze-song/sounding.ts)
- [the Vite plugin](../../src/vite.ts), [the register hook](../../src/register.ts) and [its test](../../src/register.test.ts)
- [song module tests](../../src/build-song-module/song-module.test.ts)
- [README](../../README.md)
