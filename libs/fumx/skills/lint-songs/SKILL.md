---
name: lint-songs
description: Use when setting up or tuning the music linter of @r_masseater/fumx for .fumx songs, such as checking a song for notes outside the key, parts outside a singer's range, melody leaps, semitone clashes, parallel fifths or chord changes Bach avoids, choosing and configuring the presets under fumx.lint in vite.config.ts, changing a rule's severity or options, excluding drafts, running fumx lint, reading its findings, and silencing a finding that is intended with a fumx-ignore comment. Not for writing a new rule in TypeScript.
---

# lint-songs

`fumx lint` reads `fumx.lint` from the `vite.config.ts` of the directory it runs in, lints every `.fumx` file that git lists there (tracked or untracked, not ignored), and prints each finding with file, line and column. It exits non-zero only when a finding has severity `error`; every preset rule is `warn`.

## Setup

```ts
import "@r_masseater/fumx/vite";
import { recommended } from "@r_masseater/fumx/presets";
import { defineConfig } from "vite-plus";

export default defineConfig({
  fumx: {
    lint: {
      extends: [recommended({ ranges: { vox: ["A3", "E5"] } })],
      rules: { "harmony/voice-jump": "off" },
      ignores: ["drafts/**"],
    },
  },
});
```

The side-effect import of `@r_masseater/fumx/vite` adds the `fumx` key to the type of the Vite config. Then run:

```sh
vp exec fumx lint                 # every .fumx file git lists
vp exec fumx lint songs/          # only these paths; ignores still apply
```

Each finding prints as `path:line:column severity plugin/rule message [how to fix]`.

## Core Patterns

### Give every pitched track a role first

The rules find parts by the `role` of their track (`melody`, `countermelody`, `harmony`, `bass`, `drums`), never by track name. A track without a role is skipped by nearly every rule, so a song converted from MIDI (whose pitched tracks have no role) gets almost no findings until roles are added:

```fumx
track vox  instrument piano role melody
track keys instrument piano role harmony
track low  instrument bass role bass
```

Muted tracks (`mute`) are not linted.

### Pick presets

`recommended(options)` is `pop(options)` plus `harmony()`. Add `classical()`, `progressions()` or `bach()` to `extends` for other styles. Each preset registers its plugin and sets every rule to `warn`. When choosing presets, changing options, or explaining what a finding means, read [the preset rules](references/presets.md).

### Set ranges and other options

`pop` takes `{ ranges, maxLeap, breathSeconds }`. A range is `[low, high]` as pitch names and is looked up by track name first, then by role, on top of the defaults (`melody` and `countermelody` C3–C6, `bass` E1–C4):

```ts
import { recommended } from "@r_masseater/fumx/presets";

export const songChecks = recommended({
  ranges: { vox: ["A3", "E5"], bass: ["E1", "G3"] },
  maxLeap: 9,
});
```

Options of other rules go in `rules` as a tuple, which ESLint users know: `"harmony/crowded-low-mids": ["warn", { max: 4 }]`.

### Override severities in layers

Layers apply in order: each entry of `extends`, then the config's own `rules`. A later layer that gives only a severity keeps the options an earlier layer set; a later tuple replaces them. Use `"error"` on the rules that must fail CI:

```ts
import "@r_masseater/fumx/vite";
import { recommended } from "@r_masseater/fumx/presets";
import { defineConfig } from "vite-plus";

export default defineConfig({
  fumx: {
    lint: {
      extends: [recommended({ ranges: { vox: ["A3", "E5"] } })],
      rules: { "pop/part-range": "error", "harmony/chord-above-melody": "off" },
    },
  },
});
```

### Silence an intended finding in the song

Write the directive in a `//` or `/* */` comment, name the rules separated by commas, and give the reason after `--`:

```fumx
bar {
  vox:  F5 1/4, Ab4 1/4, G4 1/2  // fumx-ignore pop/out-of-key -- borrowed from the parallel minor
}
```

| Directive                      | Covers                                  |
| ------------------------------ | --------------------------------------- |
| `fumx-ignore`                  | findings on the comment's own line      |
| `fumx-ignore-next-line`        | findings on the line after the comment  |
| `fumx-ignore-file`             | the whole file, wherever the comment is |
| `fumx-disable` … `fumx-enable` | the lines between them                  |

Without rule names a directive silences every rule. Parse errors (`fumx/parse`) cannot be silenced; fix the song instead.

## Common Mistakes

### HIGH: `fumx-ignore` on the line above the note

Wrong:

```fumx
  // fumx-ignore pop/out-of-key
  vox: F5 1/4, Ab4 1/4, G4 1/2
```

`fumx-ignore` covers only its own line, so the finding stays. Put it at the end of the note's line, or write `fumx-ignore-next-line` above it.

### HIGH: a directive without rule names on a line with other findings

`// fumx-ignore` with no names also hides every other finding on that line, such as a `pop/part-range` warning for another note in the same line. Name the rule.

### HIGH: separating rule names with spaces, or the reason without `--`

`fumx-ignore pop/out-of-key pop/part-range` reads as one unknown name and silences nothing; write `pop/out-of-key, pop/part-range`. The reason starts at a `--` with a space on each side.

### HIGH: naming a rule or plugin that is not configured

`rules: { "pop/out-of-keys": "off" }` or a rule of a preset that is not in `extends` makes the whole run fail with `rules name rules that their plugins do not have: pop/out-of-keys` or `rules name plugins that are not configured: classical`. Check the exact ids in [the preset rules](references/presets.md).

### MEDIUM: expecting findings from tracks without a role or muted tracks

Zero findings on a song whose tracks lack `role`, or whose part is `mute`, does not mean the song passes; add the roles and unmute while linting.

## Completion

Run `vp exec fumx lint` in the directory of the `vite.config.ts`. The task is done when the command loads the config without a `rules name …` failure, every remaining finding is either fixed in the song or silenced with a named rule and a reason, and the exit code matches the severities chosen (non-zero only for `error` findings).

## 出典

- [the lint runner](../../src/run-lint.ts)
- [rule resolution](../../src/check-songs/resolve.ts)
- [suppression comments](../../src/check-songs/suppressions.ts)
- [lint tests](../../src/lint.test.ts)
- [suppression tests](../../src/suppressions.test.ts)
- [the presets](../../src/presets/index.ts)
- [the pop preset](../../src/presets/check-pop/preset.ts)
- [the part range rule](../../src/presets/check-pop/part-range.ts)
