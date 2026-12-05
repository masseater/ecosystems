# @r_masseater/fumx

Everything for `.fumx` songs: read a song as a typed value, import it from TypeScript with Vite, edit it with a language server, convert a MIDI file or an Ableton Live Set to `.fumx` with a check against the original, print the keys, chords and repeated bars of a song, and lint it against musical rules such as notes outside the key, part ranges and parallel fifths.

It requires [Vite+](https://viteplus.dev/) and Node.js 26 or later. `effect` and `vite-plus` are peer dependencies.

```sh
vp add @r_masseater/fumx effect vite-plus
```

## Read a song

```ts
import { readSong } from "@r_masseater/fumx";
import { Effect } from "effect";

const source = await Effect.runPromise(
  readSong({ path: "/song.fumx", read: () => Effect.succeed(text) }),
);
if (source.status === "valid") {
  const tooHigh = source.song.notes.filter((note) => note.midi > 79);
}
```

`readSong` follows `import` statements through `read`, so the files can come from disk, memory or a network. An invalid file gives `issues` with a path, line and column, in Japanese.

Times are integer ticks, `TICKS_PER_WHOLE` to a whole note. `@r_masseater/fumx/analysis` estimates what the notes imply but the file does not write: the key of a range of bars (`keyIn`), the chord on each beat (`chordsOf`) and bars that repeat. `analyze` returns all of them for a song. Chord names follow the spelling as written, so `E G C` is `CM/E`, not `Em#5`.

## Import a song

Add the Vite plugin. TypeScript then reads a compiled song as a value.

```ts
import { fumx } from "@r_masseater/fumx/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({ plugins: [fumx()] });
```

```ts
import { song } from "./song.fumx";
```

For the TypeScript server to follow the import, list the package as a content mapper in `tsconfig.json`.

```json
{
  "compilerOptions": { "allowArbitraryExtensions": true },
  "contentMappers": [{ "package": "@r_masseater/fumx", "extensions": [".fumx"] }]
}
```

## Commands

```sh
vp exec fumx report song.fumx    # keys, chords and repeated bars as JSON
vp exec fumx convert song.mid    # or song.als; writes song.fumx
vp exec fumx lint                # every .fumx file git tracks, or the paths given
vp exec fumx language-server --stdio
```

`fumx report` lets a reader that cannot listen to the song check what was written. `fumx convert` reads the written `.fumx` back, compares it with the events of the MIDI file or the Live Set arrangement, and fails if even one differs. `midiToFumx` of `@r_masseater/fumx/convert-midi` and `alsToFumx` of `@r_masseater/fumx/convert-als` do the same from code.

## Lint

`.fumx` writes music as text, so the habits a composer keeps can be checked like code. `fumx lint` runs rules written in TypeScript over the notes of each song and prints each finding with its file, line and column. It exits non-zero only when a rule set to `"error"` reports.

```ts
import "@r_masseater/fumx/vite";
import { recommended } from "@r_masseater/fumx/presets";
import { defineConfig } from "vite-plus";

export default defineConfig({
  fumx: {
    lint: {
      extends: [recommended({ ranges: { lead: ["A3", "E5"] } })],
      rules: { "harmony/chord-above-melody": "off" },
    },
  },
});
```

| Preset                                    | What it checks                                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `pop({ ranges, maxLeap, breathSeconds })` | Notes outside the key and the chord, part ranges, melody leaps over an octave and sung lines too long for a breath |
| `harmony()`                               | Semitone clashes, close intervals in the low register, crowded low mids, harmony above the melody and voice leaps  |
| `classical()`                             | Parallel fifths and octaves between melody and bass, and strong-beat dissonances that do not step down             |
| `progressions()`                          | Names well-known progressions such as Marusa, Oudou, Komuro, Canon and ii–V–I where they start                     |
| `bach()`                                  | Chord changes Bach rarely makes in his 370 chorales, with the chords he usually picks                              |
| `recommended(popOptions)`                 | `pop` and `harmony`                                                                                                |

Every rule warns and its finding says how to fix it. Rules find parts by the `role` of their track (`melody`, `countermelody`, `harmony`, `bass`, `drums`), so give each track a role.

Write your own rules with `defineRule` and `definePlugin` of `@r_masseater/fumx/lint`, and register the plugin under a name in `plugins`:

```ts
import { definePlugin, defineRule } from "@r_masseater/fumx/lint";

const noHighBass = defineRule({
  meta: { description: "The bass stays at or below C3" },
  check: (context) => {
    for (const note of context.soundings) {
      if (note.track === "bass" && note.midi > 48) {
        context.report({ line: note.line, column: note.column, message: "The bass is too high" });
      }
    }
  },
});

export const local = definePlugin({ rules: { "no-high-bass": noHighBass } });
```

When a passage breaks a rule on purpose, say so in the file, and write why after `--`. The directives follow ESLint's: `fumx-ignore`, `fumx-ignore-next-line`, `fumx-ignore-file`, and `fumx-disable` up to `fumx-enable`.

```fumx
lead: C5 1/2, F#5 1/2  // fumx-ignore pop/out-of-key -- borrowed from the parallel minor
```

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/fumx": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)
