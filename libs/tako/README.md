# @r_masseater/tako

Draws infographics from a few lines of narrowed TypeScript. You write what the figure says, and the parts decide the layout, the spacing, the colors and the shapes.

It requires Node.js 26 or later.

```sh
vp add @r_masseater/tako
```

## Core Concepts

- **Figure**: one Typst file that states the content, while the parts decide layout and colors.
- **Part**: a function for one shape of figure, such as `flow`, `bars`, `tree` or `timeline`.
- **Kind and hero**: `kind` says what a node is, and the hero is the one number the figure is about.

## Write a figure

Write one part per file.

```ts
import { flow } from "@r_masseater/tako";

export default flow({
  hero: { big: "about $13", caption: "per day" },
  nodes: [
    { kind: "outside", icon: "forum", body: "Discord", note: "1M messages" },
    { kind: "system", icon: "smart_toy", body: "Gateway" },
    { kind: "data", icon: "database", body: "Durable Object", note: "14.8 rows each" },
  ],
});
```

The file is read, not run. Only one import from `@r_masseater/tako` and one `export default` of a part are allowed, with literals, arrays and objects inside. Anything else is reported with its line and column. `tako guide` prints these forms and the JSON Schema of every part.

`kind` is one of `person`, `system`, `data`, `amount`, `condition` and `outside`. `icon` is the name of a Material Symbols icon.

## Parts

`flow`, `cycle`, `tree`, `timeline`, `nested`, `fork`, `sysmap`, `bars`, `isotype`, `quadrant`, `annotated`

## Charts

`trend`, `stacked`, `funnel` and `sankey` wrap [primaviz](https://typst.app/universe/package/primaviz), which Typst downloads on the first render.

## Examples

The agent skill ships `assets/`, one working source per figure type with its light and dark SVG.

## Render

```sh
tako render figure.ts
tako render figure.ts --format pdf
```

It writes `figure.light.svg` and `figure.dark.svg` next to the source. `--format` is `svg` or `pdf`.

An SVG draws its text as outlines. Use `pdf` where the text must stay searchable. A figure with Japanese text needs a Japanese font installed, and Noto Sans CJK JP is the first choice.

## Agent skills

The package ships an agent skill in `skills/`. Add `permissions: { "@r_masseater/tako": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links it into the skill directories of your agents.

## License

[MIT](LICENSE)
