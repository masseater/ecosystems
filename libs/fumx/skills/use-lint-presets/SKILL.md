---
name: use-lint-presets
description: >
  Use when choosing which @r_masseater/fumx/presets presets a project extends, setting their
  options, explaining a pop/, harmony/, classical/, progressions/ or bach/ finding in plain words, or adding a preset
  for another style of writing music.
---

# use-lint-presets

Each preset returns a `fumx lint` config for one concern. List the ones you want in `extends` under `fumx.lint`.

```ts
import "@r_masseater/fumx/vite";
import { classical, harmony, pop } from "@r_masseater/fumx/presets";
import { defineConfig } from "vite-plus";

export default defineConfig({
  fumx: {
    lint: {
      extends: [
        pop({ ranges: { lead: ["A3", "E5"], bass: ["E1", "G3"] } }),
        harmony(),
        classical(),
      ],
    },
  },
});
```

## 前提

- <skill:@r_masseater/fumx#lint-songs>

## Presets

| Preset                                    | What it checks                                                                                                                         |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `pop({ ranges, maxLeap, breathSeconds })` | Key, part range, melody leaps and breath. `ranges` maps a track name or role to `[low, high]` pitch names.                             |
| `harmony()`                               | Semitone clashes, low interval limits and crowded low mids (A2-B3). It also flags harmony above the melody and chord voices that leap. |
| `classical()`                             | Parallel fifths and octaves between melody and bass. It also flags dissonances on strong beats that do not step down.                  |
| `progressions()`                          | Names famous progressions where they start. `PROGRESSIONS` lists them.                                                                 |
| `bach()`                                  | Warns on chord changes Bach rarely makes in his chorales. The detail names the chords he usually picks.                                |
| `recommended(popOptions)`                 | `pop` and `harmony`.                                                                                                                   |

`stylePluginOf(table)` turns any `StyleTable` of chord transition counts into the same rule as `bach()` for another style.

Rules read the track `role`. A track without a role is only checked by rules that look at every pitched part. Those are `out-of-key`, `semitone-clash`, `low-interval-limit` and `crowded-low-mids`.

## Explain a finding

Every report has a `detail` with the fix. When the person does not know music theory, start with what they would hear. Examples are a rumble, a wrong-sounding note, or a line that cannot be sung in one breath. Give the theory name after that.

## Add a style

Put a new style in `src/app/presets/features/check-<style>/` with its own plugin and preset function. Export both from `src/app/presets.ts`. Do not add options to an existing preset to change its style.

This skill describes [`src/app/presets.ts`](../../src/app/presets.ts), [`src/app/presets/features/check-pop/model/preset.ts`](../../src/app/presets/features/check-pop/model/preset.ts), [`src/app/presets/features/check-harmony/model/preset.ts`](../../src/app/presets/features/check-harmony/model/preset.ts), [`src/app/presets/features/check-classical/model/preset.ts`](../../src/app/presets/features/check-classical/model/preset.ts), [`src/app/presets/features/check-progressions/model/preset.ts`](../../src/app/presets/features/check-progressions/model/preset.ts) and [`src/app/presets/features/check-style/model/preset.ts`](../../src/app/presets/features/check-style/model/preset.ts).
