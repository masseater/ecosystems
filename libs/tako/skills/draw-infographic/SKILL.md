---
name: draw-infographic
description: Use when a figure, diagram, infographic or chart must be drawn as SVG or PDF with @r_masseater/tako, such as a flow with a headline number, a cycle, a tree, a timeline, boxes inside boxes, a yes/no branch, a system map, bars against a limit, icon counts, a 2x2 matrix, a labelled picture, a line, stacked bar, funnel or sankey chart. Covers writing the narrowed TypeScript source, choosing the node kinds and Material Symbols icons, and rendering light and dark files with the tako render command. Also use when tako render reports a problem, or a figure comes out on a white A4 page, without its icons, or with missing Japanese glyphs.
---

# draw-infographic

You write what the figure says as data in narrowed TypeScript, and the parts choose the layout, spacing, colors and shapes. Write one `.draft.ts` file per figure, render it with `tako render`, and look at both output files.

1. Pick the part from [Choose the part](#choose-the-part) and copy its example from `assets/`.
2. Replace the data.
3. Run `tako render <file>.draft.ts`. It must print two paths and exit 0.
4. Open `<file>.light.svg` and `<file>.dark.svg` and check them as in [Completion](#completion).

## Setup

Add `@r_masseater/tako` to the project with its package manager. It needs Node.js 26 or later and the peer dependencies `effect` and `@effect/platform-node-shared` 4. The package installs the `tako` command; run it with `vp exec tako`.

```ts
import { flow } from "@r_masseater/tako";

export default flow({
  nodes: [
    { kind: "person", icon: "person", body: "Member" },
    { kind: "system", icon: "smart_toy", body: "Gateway" },
    { kind: "data", icon: "database", body: "Store" },
  ],
});
```

```sh
tako render figure.draft.ts
```

It prints `figure.light.svg` and `figure.dark.svg` and writes them next to `figure.draft.ts`.

The file is read, not run. It holds one import from `@r_masseater/tako` and one `export default` of one part. Inside are literals, templates without placeholders, arrays and plain objects. Variables, spreads, function calls and comments that switch checks off are refused. `tako guide` prints the JSON Schema of every part.

## Core Patterns

### Describe each element as a node

Most parts take nodes, which are objects:

```text
{ kind: "system", icon: "smart_toy", body: "Gateway" }
```

- `kind` decides the color and the shape. It is one of six strings:

  | kind        | for                            | shape                       |
  | ----------- | ------------------------------ | --------------------------- |
  | `person`    | people and roles               | pill                        |
  | `system`    | programs, services, steps      | rounded rectangle           |
  | `data`      | stored data, documents, files  | page with a wavy bottom     |
  | `amount`    | money, counts, the hero number | ellipse                     |
  | `condition` | decisions, checks, limits      | lens; its arrows are dashed |
  | `outside`   | things outside the system      | dashed cloud                |

- `body` is a plain string. Keep it to a few words; the node grows to fit it.
- `icon` is optional: the name of a Material Symbols icon in its outlined style, in lowercase with underscores, such as `"smart_toy"`, `"database"`, `"forum"`, `"rule"`, `"payments"`, `"inventory_2"`.
- `note` is a small line under the node in `flow` and next to the event in `timeline`. Other parts ignore it.

Nodes never take coordinates or sizes: every part measures its content and places it. To change the picture, change the data or the part.

### Choose the part

| The figure says                                      | Part        | Example                                                              |
| ---------------------------------------------------- | ----------- | -------------------------------------------------------------------- |
| things happen in order, with one number that matters | `flow`      | [flow](assets/flow.draft.ts)                                         |
| steps repeat in a loop                               | `cycle`     | [cycle](assets/cycle.draft.ts)                                       |
| a hierarchy                                          | `tree`      | [tree](assets/tree.draft.ts)                                         |
| events over time                                     | `timeline`  | [timeline](assets/timeline.draft.ts)                                 |
| one thing contains others                            | `nested`    | [nested](assets/nested.draft.ts)                                     |
| a flow splits on a yes/no decision                   | `fork`      | [fork](assets/fork.draft.ts)                                         |
| components and who talks to whom                     | `sysmap`    | [sysmap](assets/sysmap.draft.ts)                                     |
| amounts compared, optionally against a limit         | `bars`      | [bars](assets/bars.draft.ts), [threshold](assets/threshold.draft.ts) |
| counts as repeated icons                             | `isotype`   | [isotype](assets/isotype.draft.ts)                                   |
| options placed on two axes                           | `quadrant`  | [quadrant](assets/quadrant.draft.ts)                                 |
| names pointing at parts of a picture                 | `annotated` | [annotated](assets/annotated.draft.ts)                               |
| a value over time                                    | `trend`     | [trend](assets/trend.draft.ts)                                       |
| a total split into parts                             | `stacked`   | [stacked](assets/stacked.draft.ts)                                   |
| how many remain after each stage                     | `funnel`    | [funnel](assets/funnel.draft.ts)                                     |
| quantities moving between things                     | `sankey`    | [sankey](assets/sankey.draft.ts)                                     |

Each example in `assets/` renders as it is, and its `.light.svg` and `.dark.svg` sit beside it. When you use a part other than `flow` and `bars`, read [the parts](references/parts.md) for its parameters and what each entry holds.

### Hang a hero number from a flow

```ts
import { flow } from "@r_masseater/tako";

export default flow({
  hero: { big: "about $13", caption: "per day, 500 servers", to: 2 },
  nodes: [
    { kind: "outside", icon: "forum", body: "Discord", note: "1M messages a day" },
    { kind: "system", icon: "smart_toy", body: "Gateway" },
    { kind: "data", icon: "database", body: "Durable Object", note: "14.8 rows each" },
    { kind: "condition", icon: "balance", body: "Acceptable?" },
  ],
});
```

The hero is a large amount ellipse above the row with a dashed arrow to one node. It hangs from the last node unless `to` gives a node index, counted from 0.

### Compare amounts against a limit

```ts
import { bars } from "@r_masseater/tako";

export default bars({
  unit: "$",
  rows: [
    { label: "now", value: 13 },
    { label: "fewer indexes", value: 9 },
    { label: "move to R2", value: 1 },
  ],
  limit: { value: 5, label: "budget $5" },
});
```

`unit` is written before each value (`$13`). `limit` is optional and draws a dashed vertical line with its label. The scale runs to the largest value or the limit; pass `max` to fix it. `isotype` writes its `unit` after the value instead (`30 people`), so start that unit with a space.

### Label a picture

`annotated` takes `picture: { kind, width, height }` for a rounded box in a kind's color, or `picture: { image: "photo.png", width: 300 }` for an image file beside the figure.

### Render

```sh
tako render figure.draft.ts
tako render figure.draft.ts --format pdf
```

It renders once with the light theme and once with the dark one, and writes `figure.light.svg` and `figure.dark.svg` (or `.pdf`) next to the source, replacing earlier files. An SVG draws its text as outlines, so it looks the same everywhere but its text cannot be searched or copied; use `--format pdf` where the text must stay text.

## Common Mistakes

### HIGH: An icon that does not exist

A name that is not a Material Symbols icon fails with `file not found (searched at …/.tako/icons/<name>.svg)`. Use the lowercase name with underscores.

### MEDIUM: Japanese text without a Japanese font

The parts ask for Noto Sans CJK JP, then Noto Sans JP, then Hiragino Sans. When none is installed the render still succeeds, but the Japanese characters are missing from the drawing. Install Noto Sans CJK JP before rendering Japanese text, and check with `fc-list :lang=ja` where fontconfig is available.

## Completion

- `tako render` exits 0 and prints the two files it wrote. On failure each problem is printed as `<file>:<line>:<column> <code> <message>`; fix every one and render again.
- In both files the page fits the drawing, and the dark file has a dark background.
- Every node with an `icon` shows it, and no text is missing.

## 出典

- [README](../../README.md)
- [flow, bars and figure](../../typ/tako.typ), [nodes and icons](../../typ/node.typ), [kinds and colors](../../typ/theme.typ), [shapes](../../typ/shapes.typ), [charts](../../typ/charts.typ)
