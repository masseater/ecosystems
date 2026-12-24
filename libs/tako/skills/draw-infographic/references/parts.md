# The parts

Every part is a function that takes one object, imported from `@r_masseater/tako`. The node parts take node objects (`kind`, `body`, optional `icon`) as described in [the skill](../SKILL.md#describe-each-element-as-a-node). No part takes coordinates for its elements. `tako guide` prints the exact schema.

## Node parts

### flow

`flow({ nodes, hero? })`

- `nodes`: nodes left to right with an arrow between neighbours. A node may have `note`, a small line under it.
- `hero`: `{ big, caption, to? }`. A large amount ellipse above the row, with a dashed arrow to the node with the index `to`, counted from 0 (default: the last node).

Example: [flow](../assets/flow.txt).

### cycle

`cycle({ nodes, hero? })`

- `nodes`: placed clockwise on an ellipse from the top, each with an arrow to the next and the last back to the first.
- `hero`: `{ big, caption }` in the middle of the ring.

Example: [cycle](../assets/cycle.txt).

### tree

`tree({ root })`

- `root`: a node with `children`, a list of nodes that may have `children` of their own. Laid out top down, each parent centred over its children.

Example: [tree](../assets/tree.txt).

### timeline

`timeline({ events })`

- `events`: nodes with `when` (a string written on the axis) and an optional `note`. They alternate above and below a horizontal axis in the order given; the part does not sort them.

Example: [timeline](../assets/timeline.txt).

### nested

`nested({ root })`

- `root`: a node with `children`. A node with children becomes a box titled with its icon and body, holding its children side by side; a node without children is drawn as a normal node. The outermost box is filled with its kind's color, inner boxes with the background.

Example: [nested](../assets/nested.txt).

### fork

`fork({ before?, decide, yes, no, yesLabel?, noLabel? })`

- `before`: nodes in a row leading to the decision. It may be empty.
- `decide`: one node, usually `kind: "condition"`.
- `yes`: nodes in a row above, reached by a dashed arrow labelled `yesLabel`.
- `no`: nodes in a row below, reached by a dashed arrow labelled `noLabel`.

`yes` and `no` each need at least one node.

Example: [fork](../assets/fork.txt).

### sysmap

`sysmap({ nodes, links })`

- `nodes`: nodes with a unique string `id`.
- `links`: `{ from, to, label?, condition? }`. `label` and `condition` are optional; a `condition` link is dashed in the condition color. A link joins two different nodes.

The links decide the columns: a node sits one column right of the furthest node that links to it, so draw links in the direction the data or the request moves. A link that closes a loop with the links before it, such as an answer that goes back, is drawn but does not move the columns, so write it after the links that go forward. An arrow that would cross a node between its ends curves around it. Every `from` and `to` must name an `id` in `nodes`, or the check reports it.

Example: [sysmap](../assets/sysmap.txt).

## Number parts

### bars

`bars({ rows, limit?, unit?, max? })`

- `rows`: `{ label, value }` with a `value` of 0 or more, drawn top down as horizontal bars in the amount color, each followed by the value and `unit`; a unit that ends in a currency symbol goes before the value. A value of 0 draws no bar.
- `limit`: `{ value, label }`, a dashed vertical line.
- `max`: the value at the full `width`; by default the largest value or the limit. No value may be more than `max`.

Examples: [bars](../assets/bars.txt), [threshold](../assets/threshold.txt).

### isotype

`isotype({ rows, icon?, kind?, per?, group?, unit? })`

- `rows`: `{ label, value }` with a `value` of 0 or more. Each row repeats `icon` once per `per` units, rounded, in groups of `group`, and writes the exact value with `unit` as `bars` does.
- `icon`: `"person"` when omitted.

Example: [isotype](../assets/isotype.txt).

### quadrant

`quadrant({ points, xAxis, yAxis })`

- `xAxis`, `yAxis`: `{ name, low, high }`.
- `points`: `{ x, y, label, kind?, hero? }` with `x` and `y` from 0 to 1. `x` runs left to right and `y` bottom to top; `0.5` is the crossing of the axes. A `hero` point is larger with a bold label.

Example: [quadrant](../assets/quadrant.txt).

### annotated

`annotated({ picture, notes })`

- `picture`: `{ image, width }` with a path relative to the figure, or `{ kind, width, height }` for a rounded box.
- `notes`: `{ side, x, y, name, note? }` with `side` `"left"` or `"right"` and `x` and `y` from 0 to 1. `x` and `y` are fractions of the picture's width and height from its top left; a leader line runs from that point to the name on the given side. `note` is optional.

Example: [annotated](../assets/annotated.txt).

## Chart parts

The charts wrap the primaviz Typst package, which Typst downloads on the first render. `kind` picks the color from the six kinds and defaults to `"amount"`.

### trend

`trend({ labels, series, kind? })`

- `labels`: strings along the x axis.
- `series`: `[{ name, values }]`, one value per label. One series draws a line with its values written on it; several draw one line each, in the `kind` color and then the system, data and person colors.

Example: [trend](../assets/trend.txt).

### stacked

`stacked({ labels, series, kind? })`

- `series`: `{ name, values }`, one value of 0 or more per label, stacked in shades of the `kind` color. The names are written inside the first bar, so put the bar whose parts are largest first.

Example: [stacked](../assets/stacked.txt).

### funnel

`funnel({ stages, kind? })`

- `stages`: `[{ label, value }]` from the widest stage to the narrowest.

Example: [funnel](../assets/funnel.txt).

### sankey

`sankey({ nodes, flows })`

- `nodes`: `{ name, kind? }`.
- `flows`: `{ from, to, value }`, naming the nodes by `name`, with a `value` over 0. The flows may not lead back to a node they came from: name the node twice, such as `"stock"` and `"stock, returned"`.

Example: [sankey](../assets/sankey.txt).
