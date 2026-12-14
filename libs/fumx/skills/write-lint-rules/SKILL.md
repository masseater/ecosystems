---
name: write-lint-rules
description: Use when a .fumx song needs a check of its own that the presets of @r_masseater/fumx do not provide, such as keeping a part below a pitch, limiting note density or enforcing a house style, by writing a lint rule in TypeScript with defineRule and definePlugin, reading the notes it sees with their positions and roles, taking options, registering the plugin under fumx.lint in vite.config.ts, and testing the rule against song text. Not for choosing or configuring the bundled presets.
---

# write-lint-rules

A rule is a plain object with `meta.description` and a synchronous `check(context)` that calls `context.report` once per finding. Rules live in a plugin, the plugin is registered under a name in `fumx.lint.plugins`, and the rule's id is `<plugin name>/<rule key>`.

## 前提

- <skill:@r_masseater/fumx#lint-songs>
- [rule types](../../src/check-songs/types.ts)
- [the rule runner](../../src/check-songs/run.ts)
- [rule resolution](../../src/check-songs/resolve.ts)
- [the notes a rule sees](../../src/analyze-song/sounding.ts)
- [the compiled note](../../src/song/events.ts)
- [lint tests](../../src/lint.test.ts)

## Setup

```ts
// lint/bass-ceiling.ts
import { definePlugin, defineRule } from "@r_masseater/fumx/lint";
import { Option, Predicate } from "effect";

const C3 = 48;

const bassCeiling = defineRule({
  meta: { description: "The bass stays at or below a pitch" },
  check: (context) => {
    const max = Predicate.isNumber(context.options["max"]) ? context.options["max"] : C3;
    for (const sounding of context.soundings) {
      const isBass = Option.exists(sounding.role, (role) => role === "bass");
      if (isBass && sounding.midi > max) {
        context.report({
          line: sounding.line,
          column: sounding.column,
          message: `${sounding.spelling} in ${sounding.track} is above the bass ceiling`,
          detail: "Move it down an octave",
        });
      }
    }
  },
});

export const local = definePlugin({ rules: { "bass-ceiling": bassCeiling } });
```

```ts
// vite.config.ts
import "@r_masseater/fumx/vite";
import { recommended } from "@r_masseater/fumx/presets";
import { defineConfig } from "vite-plus";

import { local } from "./lint/bass-ceiling.ts";

export default defineConfig({
  fumx: {
    lint: {
      extends: [recommended()],
      plugins: { local },
      rules: { "local/bass-ceiling": ["warn", { max: 50 }] },
    },
  },
});
```

`vp exec fumx lint` then prints findings such as `song.fumx:12:9 warn local/bass-ceiling E3 in low is above the bass ceiling [Move it down an octave]`.

## Core Patterns

### Read notes from `context.soundings`

Each sounding is one note of an unmuted track, with:

- `line` and `column`: where the note is written in the file, ready for `report`.
- `track`, `role` (an `Option` of `melody`, `countermelody`, `harmony`, `bass`, `drums`, `texture`), `bar` (from 1).
- `midi`, `spelling` as written (`Ab4`), `pitchClass` (`Ab`).
- `start` and `end` in ticks from the start of the song; `end` already shortens the note by its `gate`.

Match parts by role, not by track name, so the rule works however the song names its tracks. `role` is an `Option`, so test it with `Option.exists(sounding.role, …)`; comparing it to a string with `===` is a type error.

### Use the whole song when notes are not enough

`context.song` holds the compiled song: `bars` (with `meter`, `tempo`, `start`, `length`, `section`), `tracks`, `notes`, `hits`, `controls` and more. Times are integer ticks, `TICKS_PER_WHOLE` (from `@r_masseater/fumx`) to a whole note. `@r_masseater/fumx/analysis` gives `keyIn(song)({ fromBar, toBar })`, `chordsOf(song)` and `overlapOf(a)(b)` for rules about keys, chords and simultaneous notes.

When reporting from `context.song.notes`, report at `note.sourceLine` and `note.sourceColumn`. `note.line` is the index of the line inside its bar, not a line of the file.

### Take options

`context.options` is the second element of the rule's tuple in `rules`, typed as `Record<string, unknown>`. Check each value's type and fall back to a default, as above. A severity alone (`"warn"`) passes `{}`.

### Test the rule against song text

```ts
import { expect, it } from "@effect/vitest";
import { format, lintText } from "@r_masseater/fumx/lint";
import { Array as Arr, Effect } from "effect";

import { local } from "./bass-ceiling.ts";

const song = `song "test"
instrument bass sample "bass.flac" root C2
track low instrument bass role bass
bar meter 4/4 tempo 120bpm {
  low: C2 1/2, D3 1/2
}
`;

it.effect("reports a bass note above C3", () =>
  Effect.gen(function* reportsHighBass() {
    const found = yield* lintText({
      path: "/song.fumx",
      text: song,
      config: { plugins: { local }, rules: { "local/bass-ceiling": "warn" } },
    });

    expect(Arr.map(found, format)).toStrictEqual([
      "/song.fumx:5:16 warn local/bass-ceiling D3 in low is above the bass ceiling [Move it down an octave]",
    ]);
  }),
);
```

`lintText` returns the findings sorted by line and column; a song that does not read gives `fumx/parse` errors instead of running the rules.

## Common Mistakes

### HIGH: reporting at `note.line`

Wrong:

```ts
for (const note of context.song.notes) {
  if (note.midi > 48) {
    context.report({ line: note.line, message: "too high" });
  }
}
```

`note.line` counts the lines inside a bar from 0, so the finding points at the top of the file and a `fumx-ignore` on the note's line does not match it. Use `context.soundings` (`line`, `column`) or `note.sourceLine` and `note.sourceColumn`. Iterating `song.notes` also includes muted tracks, which `soundings` leave out.

### HIGH: registering the plugin without a severity

`plugins: { local }` with no `"local/bass-ceiling"` entry in `rules` runs the rule as `error`, so `fumx lint` exits non-zero on the first finding. Set `"warn"` unless the finding must fail the run.

### HIGH: a rule that throws

An exception in `check` fails the whole run with `local/bass-ceiling failed: Error: …` and no findings are printed. Guard values that may be missing (`Option`, empty arrays) instead of throwing.

### MEDIUM: a mistyped rule id

A key in `rules` whose plugin is not in `plugins`, or whose rule is not in that plugin, fails the run with `rules name plugins that are not configured: …` or `rules name rules that their plugins do not have: …`. The id is `<key in plugins>/<key in the plugin's rules>`.

## Completion

The rule is done when a `lintText` test shows the expected `path:line:column severity id message` for a song that breaks the rule and nothing for one that keeps it, and `vp exec fumx lint` loads the config without a `rules name …` failure and prints the rule's findings at the notes' own lines.
