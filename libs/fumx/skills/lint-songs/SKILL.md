---
name: lint-songs
description: >
  Use when setting up fumx lint in vite.config.ts, running it on .fumx songs, writing a
  music rule in TypeScript with defineRule, or silencing a finding with a fumx-ignore comment.
---

# lint-songs

`fumx lint` lints `.fumx` songs. Each rule sees the song as data and reports findings by file line and column.

## Setup

```ts
import "@r_masseater/fumx/vite";
import { recommended } from "@r_masseater/fumx/presets";
import { defineConfig } from "vite-plus";

export default defineConfig({ fumx: { lint: { extends: [recommended()] } } });
```

Run `vp exec fumx lint`. It lints every `.fumx` file git tracks, or the paths given. It exits non-zero only when a rule set to `"error"` reports.

## Config

| Key       | Holds                                                                     |
| --------- | ------------------------------------------------------------------------- |
| `extends` | Configs applied first; later entries and the config's own keys win        |
| `plugins` | `{ name: plugin }`; a plugin's rules become `name/rule` and run as errors |
| `rules`   | `"off"`, `"warn"`, `"error"` or `[severity, options]` per `plugin/rule`   |
| `ignores` | Globs of files to skip                                                    |

Naming a plugin in `rules` that `plugins` does not register fails the run.

## Write a rule

`check(context)` gets `song` (the parsed `Song`), `soundings` (notes of unmuted tracks with `track`, `role`, `midi`, `start`, `end`, `bar`, `line`, `column`), `options` and `report({ line, column, message, detail })`. Times are ticks. `end` already accounts for the note's gate. Keys and chords come from `@r_masseater/fumx/analysis`.

Report with the sounding's `line` and `column` so the finding points at the note in the file.

## Ignore a finding

`// fumx-ignore rule-a, rule-b` on the line, `// fumx-ignore-next-line` on the line above, `// fumx-ignore-file` anywhere, or `// fumx-disable rule-a` ... `// fumx-enable rule-a` around a passage. Without rule names it covers every rule. Write the reason after `--`, for example `// fumx-disable pop/melody-leap -- the chorus jumps on purpose`.

This skill describes [`src/app/lint.ts`](../../src/app/lint.ts), [`src/features/check-songs/model/types.ts`](../../src/features/check-songs/model/types.ts) and [`src/features/check-songs/model/suppressions.ts`](../../src/features/check-songs/model/suppressions.ts).
