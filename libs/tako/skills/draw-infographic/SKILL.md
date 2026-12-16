---
name: draw-infographic
description: Use when a figure, diagram, infographic or chart must be drawn as SVG or PDF with @r_masseater/tako, such as a flow with a headline number, a cycle, a tree, a timeline, boxes inside boxes, a yes/no branch, a system map, bars against a limit, icon counts, a 2x2 matrix, a labelled picture, a line, stacked bar, funnel or sankey chart. Covers writing the Typst source, choosing the node kinds and Material Symbols icons, and rendering light and dark files with the tako render command. Also use when tako render fails with a Typst error, or a figure comes out on a white A4 page, without its icons, or with missing Japanese glyphs.
---

# draw-infographic

You write what the figure says as Typst data, and the parts choose the layout, spacing, colors and shapes. Write one `.typ` file per figure, render it with `tako render`, and look at both output files.

1. Pick the part from [Choose the part](#choose-the-part) and copy its example from `assets/`.
2. Replace the data. Keep the two header lines.
3. Run `tako render <file>.typ`. It must print two paths and exit 0.
4. Open `<file>.light.svg` and `<file>.dark.svg` and check them as in [Completion](#completion).

## Setup

Add `@r_masseater/tako` to the project with its package manager. It needs Node.js 26 or later and the peer dependencies `effect` and `@effect/platform-node-shared` 4. The package installs the `tako` command; run it through the package manager, such as `pnpm exec tako` or `npx tako`.

```typst
#import "/.tako/tako.typ": *
#show: figure

#flow(
  nodes: (
    (kind: "person", icon: "person", body: [Member]),
    (kind: "system", icon: "smart_toy", body: [Gateway]),
    (kind: "data", icon: "database", body: [Store]),
  ),
)
```

```sh
tako render figure.typ
```

It prints `figure.light.svg` and `figure.dark.svg` and writes them next to `figure.typ`.

- `/.tako/` is not a folder you create. When it renders, tako mounts its parts and the icons the file names under `.tako/` in the folder of the figure, and `/` in a Typst path is that folder. A figure in any folder imports `/.tako/tako.typ`.
- `#show: figure` is tako's `figure`, which the import brings in and which replaces Typst's own `figure`. It sizes the page to the drawing with a 24pt margin, fills it with the theme's background and sets the fonts. Without it the drawing sits on a white A4 page in both themes.

## Core Patterns

### Describe each element as a node

Most parts take nodes, which are dictionaries:

```typst
(kind: "system", icon: "smart_toy", body: [Gateway])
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

- `body` is Typst content in square brackets. Keep it to a few words; the node grows to fit it.
- `icon` is optional: the name of a Material Symbols icon in its outlined style, in lowercase with underscores, such as `"smart_toy"`, `"database"`, `"forum"`, `"rule"`, `"payments"`, `"inventory_2"`.
- `note` is a small line under the node in `flow` and next to the event in `timeline`. Other parts ignore it.

Nodes never take coordinates or sizes: every part measures its content and places it. To change the picture, change the data or the part.

### Choose the part

| The figure says                                      | Part        | Example                                                            |
| ---------------------------------------------------- | ----------- | ------------------------------------------------------------------ |
| things happen in order, with one number that matters | `flow`      | [flow.typ](assets/flow.typ)                                        |
| steps repeat in a loop                               | `cycle`     | [cycle.typ](assets/cycle.typ)                                      |
| a hierarchy                                          | `tree`      | [tree.typ](assets/tree.typ)                                        |
| events over time                                     | `timeline`  | [timeline.typ](assets/timeline.typ)                                |
| one thing contains others                            | `nested`    | [nested.typ](assets/nested.typ)                                    |
| a flow splits on a yes/no decision                   | `fork`      | [fork.typ](assets/fork.typ)                                        |
| components and who talks to whom                     | `sysmap`    | [sysmap.typ](assets/sysmap.typ)                                    |
| amounts compared, optionally against a limit         | `bars`      | [bars.typ](assets/bars.typ), [threshold.typ](assets/threshold.typ) |
| counts as repeated icons                             | `isotype`   | [isotype.typ](assets/isotype.typ)                                  |
| options placed on two axes                           | `quadrant`  | [quadrant.typ](assets/quadrant.typ)                                |
| names pointing at parts of a picture                 | `annotated` | [annotated.typ](assets/annotated.typ)                              |
| a value over time                                    | `trend`     | [trend.typ](assets/trend.typ)                                      |
| a total split into parts                             | `stacked`   | [stacked.typ](assets/stacked.typ)                                  |
| how many remain after each stage                     | `funnel`    | [funnel.typ](assets/funnel.typ)                                    |
| quantities moving between things                     | `sankey`    | [sankey.typ](assets/sankey.typ)                                    |

Each example in `assets/` renders as it is, and its `.light.svg` and `.dark.svg` sit beside it. When you use a part other than `flow` and `bars`, read [the parts](references/parts.md) for its parameters and what each entry holds.

### Hang a hero number from a flow

```typst
#import "/.tako/tako.typ": *
#show: figure

#flow(
  hero: (big: [about \$13], caption: [per day, 500 servers], to: 2),
  nodes: (
    (kind: "outside", icon: "forum", body: [Discord], note: [1M messages a day]),
    (kind: "system", icon: "smart_toy", body: [Gateway]),
    (kind: "data", icon: "database", body: [Durable Object], note: [14.8 rows each]),
    (kind: "condition", icon: "balance", body: [Acceptable?]),
  ),
)
```

The hero is a large amount ellipse above the row with a dashed arrow to one node. It hangs from the last node unless `to` gives a node index, counted from 0.

### Compare amounts against a limit

```typst
#import "/.tako/tako.typ": *
#show: figure

#bars(
  unit: "$",
  rows: ((label: [now], value: 13), (label: [fewer indexes], value: 9), (label: [move to R2], value: 1)),
  limit: (value: 5, label: [budget \$5]),
)
```

`unit` is a string written before each value (`$13`). `limit` is optional and draws a dashed vertical line with its label. The scale runs to the largest value or the limit; pass `max` to fix it. `isotype` writes its `unit` after the value instead (`30 people`), so start that unit with a space.

### Draw a chart

The chart parts live in a second file and wrap the primaviz Typst package, which Typst downloads from its package registry on the first render, so the first chart render needs network access. Import `figure` from `tako.typ` as well, because `charts.typ` does not export it:

```typst
#import "/.tako/tako.typ": figure
#import "/.tako/charts.typ": *
#show: figure

#trend(labels: ("Sep", "Oct", "Nov"), series: ((name: "commits", values: (120, 180, 260)),))
```

### Color your own content with the theme

Anything you draw yourself, such as the picture of `annotated`, takes its colors from `kinds` and `tokens`, which the import brings in. Each kind has `stroke` and `fill`; `tokens` has `bg`, `ink` (text), `sub` (secondary text and arrows) and `line` (axes and rules).

```typst
#import "/.tako/tako.typ": *
#show: figure

#annotated(
  picture: rect(width: 300pt, height: 220pt, radius: 28pt, fill: kinds.system.fill, stroke: 2pt + kinds.system.stroke),
  notes: ((side: "right", x: 0.9, y: 0.35, name: [Writer], note: [14.8 rows each]),),
)
```

These values change with the theme, so the same source draws correctly in light and dark. An `rgb(...)` you write yourself stays the same in both.

### Render

```sh
tako render figure.typ
tako render figure.typ --format pdf
```

It renders once with the light theme and once with the dark one, and writes `figure.light.svg` and `figure.dark.svg` (or `.pdf`) next to the source, replacing earlier files. An SVG draws its text as outlines, so it looks the same everywhere but its text cannot be searched or copied; use `--format pdf` where the text must stay text.

## Common Mistakes

### HIGH: A one-element list without its trailing comma

```typst
yes: ((kind: "data", icon: "database", body: [Store])),
```

In Typst, parentheses around one value are only grouping, so this is a dictionary, not a list of one node. The part fails with `cannot add array and dictionary` or `type dictionary has no method map`. Write the comma:

```typst
yes: ((kind: "data", icon: "database", body: [Store]),),
```

The same holds for every list of one: `nodes`, `rows`, `children`, `series`, `notes`, `points`.

### HIGH: A dollar sign in content

`[$13]` starts a math formula and the render fails with `unclosed delimiter`. Write `[\$13]`. Strings such as `unit: "$"` need no escape.

### HIGH: Leaving out `#show: figure`

The render succeeds, but the figure sits at the top of a white A4 page, and the dark file has no dark background. With only `charts.typ` imported, `#show: figure` names Typst's own `figure` and has the same result; import `figure` from `tako.typ`.

### HIGH: An icon that tako did not mount

tako reads the figure's source and mounts an icon only for a lowercase word of letters, digits and underscores that stands between two `"` characters. The render fails with `file not found (searched at …/.tako/icons/<name>.svg)` when:

- the name is not a Material Symbols icon, or is written in another case (`"Dns"`) or with hyphens;
- the name is built from pieces, such as `"smart_" + "toy"`, so the whole name never appears in quotes;
- `isotype` is called without `icon`: its default `"person"` is written in tako's file, not in yours, so it is never mounted. Always pass `icon`;
- a stray `"` in content earlier in the file, such as `[a 5" screen]`, shifts the pairing of quotes, so the names after it are read as text between strings. Write `#sym.quote.double` in content for a lone double quote.

Names kept in a list and passed to the nodes later work, because each one is still written in quotes.

### HIGH: A kind that does not exist

`kind: "service"` fails with `dictionary does not contain key "service"`. Use one of the six kinds.

### MEDIUM: An empty branch in `fork`

`fork` needs at least one node in both `yes` and `no`; an empty list fails with `array is empty`. Use `flow` when there is only one way forward.

### MEDIUM: Japanese text without a Japanese font

The parts ask for Noto Sans CJK JP, then Noto Sans JP, then Hiragino Sans. When none is installed the render still succeeds, but the Japanese characters are missing from the drawing. Install Noto Sans CJK JP before rendering Japanese text, and check with `fc-list :lang=ja` where fontconfig is available.

## Completion

- `tako render` exits 0 and prints the two files it wrote. On failure it prints `tako: <file>: <Typst message>`, followed by `while calling <function>` lines that name the part that failed; fix the source with the mistakes above and render again.
- In both files the page fits the drawing, and the dark file has a dark background.
- Every node with an `icon` shows it, and no text is missing.

## 出典

- [README](../../README.md)
- [flow, bars and figure](../../typ/tako.typ), [nodes and icons](../../typ/node.typ), [kinds and colors](../../typ/theme.typ), [shapes](../../typ/shapes.typ), [charts](../../typ/charts.typ)
