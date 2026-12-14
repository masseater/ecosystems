# The parts

Every part is a Typst function that takes named arguments. The node parts take node dictionaries (`kind`, `body`, optional `icon`) as described in [the skill](../SKILL.md#describe-each-element-as-a-node). Defaults are given as `name: default`. Lengths such as `gap` only spread the layout; no part takes coordinates for its elements.

All parts except the charts come from `#import "/.tako/tako.typ": *`. The charts come from `#import "/.tako/charts.typ": *`, together with `#import "/.tako/tako.typ": figure`.

## Node parts

### flow

`flow(nodes: (), hero: none, gap: 64pt)`

- `nodes`: nodes left to right with an arrow between neighbours. A node may have `note`, a small line under it.
- `hero`: `(big: [...], caption: [...], to: index)`. A large amount ellipse above the row, with a dashed arrow to node `to` (default: the last node).

Example: [flow.typ](../assets/flow.typ).

### cycle

`cycle(nodes: (), hero: none)`

- `nodes`: placed clockwise on an ellipse from the top, each with an arrow to the next and the last back to the first.
- `hero`: `(big: [...], caption: [...])` in the middle of the ring.

Example: [cycle.typ](../assets/cycle.typ).

### tree

`tree(root: (), gap-x: 28pt, gap-y: 64pt)`

- `root`: a node with `children`, a list of nodes that may have `children` of their own. Laid out top down, each parent centred over its children.

Example: [tree.typ](../assets/tree.typ).

### timeline

`timeline(events: (), gap: 36pt)`

- `events`: nodes with `when` (content written on the axis) and an optional `note`. They alternate above and below a horizontal axis in the order given; the part does not sort them.

Example: [timeline.typ](../assets/timeline.typ).

### nested

`nested(root: ())`

- `root`: a node with `children`. A node with children becomes a box titled with its icon and body, holding its children side by side; a node without children is drawn as a normal node. The outermost box is filled with its kind's color, inner boxes with the background.

Example: [nested.typ](../assets/nested.typ).

### fork

`fork(before: (), decide: (), yes: (), no: (), yes-label: [], no-label: [], gap: 56pt)`

- `before`: nodes in a row leading to the decision. It may be empty.
- `decide`: one node, usually `kind: "condition"`.
- `yes`: nodes in a row above, reached by a dashed arrow labelled `yes-label`.
- `no`: nodes in a row below, reached by a dashed arrow labelled `no-label`.

`yes` and `no` each need at least one node.

Example: [fork.typ](../assets/fork.typ).

### sysmap

`sysmap(nodes: (), links: (), gap-x: 110pt, gap-y: 40pt)`

- `nodes`: nodes with a unique string `id`.
- `links`: `(from: id, to: id, label: [...], condition: true)`. `label` and `condition` are optional; a `condition` link is dashed in the condition color.

The links decide the columns: a node sits one column right of the furthest node that links to it, so draw links in the direction the data or the request moves. An arrow that would cross a node between its ends curves around it. Every `from` and `to` must name an `id` in `nodes`, or the render fails with `dictionary does not contain key`.

Example: [sysmap.typ](../assets/sysmap.typ).

## Number parts

### bars

`bars(rows: (), limit: none, unit: "", max: auto, width: 520pt)`

- `rows`: `(label: [...], value: number)`, drawn top down as horizontal bars in the amount color, each followed by `unit` and the value.
- `limit`: `(value: number, label: [...])`, a dashed vertical line.
- `max`: the value at the full `width`; by default the largest value or the limit.

Examples: [bars.typ](../assets/bars.typ), [threshold.typ](../assets/threshold.typ).

### isotype

`isotype(rows: (), icon: "person", kind: "amount", per: 1, group: 5, unit: "", size: 30pt)`

- `rows`: `(label: [...], value: number)`. Each row repeats `icon` once per `per` units, rounded, in groups of `group`, and writes the exact value followed by `unit`.
- `icon`: always write it in the figure, even when it is `"person"`. tako mounts only the icons named in quotes in the figure's own file, so the default alone fails with `file not found`.

Example: [isotype.typ](../assets/isotype.typ).

### quadrant

`quadrant(points: (), x-axis: (), y-axis: (), size: 420pt)`

- `x-axis`, `y-axis`: `(name: [...], low: [...], high: [...])`.
- `points`: `(x: 0..1, y: 0..1, label: [...], kind: "system", hero: false)`. `x` runs left to right and `y` bottom to top; `0.5` is the crossing of the axes. A `hero` point is larger with a bold label.

Example: [quadrant.typ](../assets/quadrant.typ).

### annotated

`annotated(picture: none, notes: (), gap: 56pt, note-width: 220pt)`

- `picture`: any content, such as `image("photo.png", width: 300pt)` with a path relative to the figure, or a shape colored with `kinds` and `tokens`.
- `notes`: `(side: "left" or "right", x: 0..1, y: 0..1, name: [...], note: [...])`. `x` and `y` are fractions of the picture's width and height from its top left; a leader line runs from that point to the name on the given side. `note` is optional.

Example: [annotated.typ](../assets/annotated.typ).

## Chart parts

The charts wrap the primaviz Typst package, which Typst downloads on the first render. `kind` picks the color from the six kinds and defaults to `"amount"`.

### trend

`trend(labels: (), series: (), kind: "amount", width: 520pt, height: 280pt)`

- `labels`: strings along the x axis.
- `series`: `((name: "...", values: (...)),)`. One series draws a line with its values written on it; several draw one line each, in the `kind` color and then the system, data and person colors.

Example: [trend.typ](../assets/trend.typ).

### stacked

`stacked(labels: (), series: (), kind: "amount", width: 520pt, height: 300pt)`

- `series`: `(name: "...", values: (...))`, one value per label, stacked in shades of the `kind` color. The names are written inside the first bar, so put the bar whose parts are largest first.

Example: [stacked.typ](../assets/stacked.typ).

### funnel

`funnel(stages: (), kind: "amount", width: 520pt, height: 300pt)`

- `stages`: `(("name", number), ...)` from the widest stage to the narrowest.

Example: [funnel.typ](../assets/funnel.typ).

### sankey

`sankey(nodes: (), flows: (), width: 560pt, height: 320pt)`

- `nodes`: `(name: "...", kind: "...")`, or a plain string for a system-colored node.
- `flows`: `(from: "name", to: "name", value: number)`, naming the nodes by `name`.

Example: [sankey.typ](../assets/sankey.typ).
