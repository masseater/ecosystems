---
name: add-scroll-chip-row
description: >
  Use when a React page shows a row of filter chips or tags that must scroll sideways instead of
  wrapping: ScrollChipRow of @r_masseater/masseater-utils/skerm, the stylesheet it needs, the aria attributes that
  mark the current chip, and the colors of its arrow buttons.
---

# add-scroll-chip-row

`@r_masseater/masseater-utils/skerm` keeps a row of chips on one line. The current chip scrolls into view, the edges fade where chips are hidden, and arrow buttons page the row on a device with a hovering pointer. Use it instead of writing the scrolling, the fade or the arrows again.

## Setup

```sh
vp add @r_masseater/masseater-utils react effect
```

Import the stylesheet once, in the entry of the site: `import "@r_masseater/masseater-utils/skerm.css";`.

## Put chips in the row

```tsx
import { ScrollChipRow } from "@r_masseater/masseater-utils/skerm";

export const Kinds = ({
  kinds,
  current,
}: Readonly<{ kinds: readonly string[]; current: string }>) => (
  <ScrollChipRow label="Kinds">
    {kinds.map((kind) => (
      <li key={kind}>
        <button aria-pressed={kind === current} type="button">
          {kind}
        </button>
      </li>
    ))}
  </ScrollChipRow>
);
```

- The children are list items. `label` names the row for screen readers.
- Mark the current chip with `aria-current` (not `"false"`) or `aria-pressed="true"`. The row scrolls to that chip when it changes.

## Match the theme

Set `--skerm-surface`, `--skerm-on-surface`, `--skerm-border` and `--skerm-hover` on any ancestor of the row, such as `:root`. Each one falls back to a system color, so a site with its own theme maps its tokens to them once.

## Common mistakes

- Do not wrap the chips in your own `overflow-x` container. The row already scrolls, and a second scroller breaks the fade and the arrows.
- Do not give a chip `aria-current="false"` to mean "not current" unless you want it ignored. The row skips `"false"`.

This skill describes [`src/app`](../../src/app), [`src/features/scroll-chip-row`](../../src/features/scroll-chip-row) and [`README.md`](../../README.md).
