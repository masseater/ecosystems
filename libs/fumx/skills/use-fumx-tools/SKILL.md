---
name: use-fumx-tools
description: >
  Use when a .fumx song must be imported from TypeScript, checked or converted: the fumx Vite
  plugin, the TypeScript content mapper, fumx report for keys, chords and repeated bars,
  fumx convert for turning a MIDI file or an Ableton Live Set into .fumx with a check against the
  original, and fumx language-server.
---

# use-fumx-tools

`.fumx` is a text format for music. This package turns it into something TypeScript, an editor and an agent can use.

## Setup

```sh
vp add @r_masseater/fumx effect vite-plus
```

## Import a song from TypeScript

```ts
import { fumx } from "@r_masseater/fumx/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({ plugins: [fumx()] });
```

Then `import { song } from "./song.fumx"` gives a typed value. Add the content mapper to `tsconfig.json` so the TypeScript server resolves it:

```json
{ "contentMappers": [{ "package": "@r_masseater/fumx", "extensions": [".fumx"] }] }
```

A Node.js script that does not run through Vite imports the same way once it starts with `node --import @r_masseater/fumx/register script.ts`.

## Check what was written

```sh
vp exec fumx report song.fumx
```

It prints the keys, chords and repeated bars as JSON. Read it to confirm that the song you wrote has the harmony and the structure you meant, since you cannot listen to it.

## Convert a MIDI file or a Live Set

```sh
vp exec fumx convert song.mid
vp exec fumx convert song.als
```

The command writes `song.fumx`, reads it back, and compares it with the events of the original. It fails if even one event differs. Do not hand edit the output to make it pass.

## Common mistakes

### Importing `.fumx` without the content mapper

Wrong: add only the Vite plugin. The build works, but the editor reports that the module has no declaration.

Correct: add the plugin and the `contentMappers` entry, and set `allowArbitraryExtensions`.

This skill describes [`src`](../../src), [`bin`](../../bin) and [`README.md`](../../README.md).
