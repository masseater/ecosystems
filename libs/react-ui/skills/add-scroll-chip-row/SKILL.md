---
name: add-scroll-chip-row
description: Use when a React page needs one row of category, tag or filter chips that scrolls sideways instead of wrapping, keeps the selected chip in view, fades at its edges and shows paging arrows to mouse users, with ScrollChipRow from @r_masseater/react-ui/skerm. Covers loading its stylesheet, marking the current chip so the row scrolls to it, colors and fade width, and what keyboard, touch and mouse users get. Not for the shared theme, tables that scroll, or page navigation bars that fit on one line.
---

# add-scroll-chip-row

`ScrollChipRow` renders a labelled `<nav>` around a `<ul role="list">` that scrolls on the inline axis. It scrolls to the current chip on mount and whenever the current chip changes; the fade and the arrow buttons come from its stylesheet, not from JavaScript.

## Setup

```sh
vp add @r_masseater/react-ui react effect
```

```tsx
import { ScrollChipRow } from "@r_masseater/react-ui/skerm";
import type { ReactNode } from "react";

import "@r_masseater/react-ui/skerm.css";

export const CategoryChips = ({
  categories,
  current,
}: Readonly<{ categories: readonly string[]; current: string }>): ReactNode => (
  <ScrollChipRow label="Categories">
    {categories.map((category) => (
      <li key={category}>
        <a href={`/blog/${category}/`} aria-current={category === current ? "page" : undefined}>
          {category}
        </a>
      </li>
    ))}
  </ScrollChipRow>
);
```

- `label` becomes the `aria-label` of the `<nav>`; give each row on a page a different label.
- Load the stylesheet once per app. Importing `@r_masseater/react-ui/skerm.css` from a module works with Vite. An app on the shared theme already has it, because `@r_masseater/react-ui/theme.css` imports it (see <skill:@r_masseater/react-ui#apply-shared-theme>).
- Without the stylesheet the chips stack as a vertical bullet list and both arrow buttons stay visible.

## Core Patterns

### Mark the current chip with ARIA

The row finds the current chip with this selector, anywhere inside the row:

```css
[aria-current]:
  not([aria-current="false"]),
  [aria-pressed="true"];
```

- A chip that navigates is a link with `aria-current="page"`, as in Setup.
- A chip that filters the list in place is a toggle button with `aria-pressed`:

```tsx
import { ScrollChipRow } from "@r_masseater/react-ui/skerm";
import { useState } from "react";
import type { ReactNode } from "react";

export const TagFilter = ({ tags }: Readonly<{ tags: readonly string[] }>): ReactNode => {
  const [selected, setSelected] = useState<string | undefined>(undefined);
  return (
    <ScrollChipRow label="Tags">
      {tags.map((tag) => (
        <li key={tag}>
          <button
            type="button"
            aria-pressed={tag === selected}
            onClick={() => {
              setSelected(tag === selected ? undefined : tag);
            }}
          >
            {tag}
          </button>
        </li>
      ))}
    </ScrollChipRow>
  );
};
```

On mount the row reveals the first chip that matches. A `MutationObserver` watches `aria-current`, `aria-pressed` and added or removed chips, and reveals the current chip again after each change. A chip that already lies fully inside the row, clear of the fades, is left where it is; any other chip is scrolled to the middle of the row, never before the start.

### Pass list items as children

The scroller is a `<ul>`, so each chip is an `<li>` that holds the link or button. Every direct child of the scroller gets `flex: none` and `white-space: nowrap`, so a chip never shrinks or wraps its text. Style the chip itself (the link or button) as the app likes; the row does not style chips.

### Set the colors and the fade

The stylesheet reads no theme. It reads these custom properties, which inherit, so set them on `:root` or any ancestor of the row:

| Property             | Used for                         | Fallback                            |
| -------------------- | -------------------------------- | ----------------------------------- |
| `--skerm-surface`    | Arrow button background          | `Canvas`                            |
| `--skerm-on-surface` | Arrow icon color                 | `CanvasText`                        |
| `--skerm-border`     | Arrow button border              | `GrayText`                          |
| `--skerm-hover`      | Arrow button background on hover | 8% `CanvasText` mixed into `Canvas` |

`@r_masseater/react-ui/theme.css` maps them to the shared tokens (`--background`, `--foreground`, `--border`, `--muted`).

The fade width is `--skerm-fade-size` (default `3rem`). The stylesheet declares it on the scroller itself, so override it on the same selector, after the stylesheet:

```css
[data-slot="skerm-scroller"] {
  --skerm-fade-size: 2rem;
}
```

The same value is the scroll padding and the margin the row keeps clear when it decides whether the current chip is visible.

### Know what each kind of user gets

- Mouse and trackpad users (`(hover: hover) and (pointer: fine)`) see an arrow at each edge only while there is more to scroll in that direction. One click scrolls 80% of the row's width.
- The arrows are `aria-hidden` and not focusable. Keyboard users tab through the chips and the browser scrolls the focused chip into view; touch users swipe. Do not add other arrow buttons or show the scrollbar.
- The fade and the arrows use scroll-driven animations. A browser without them shows no fade and no arrows, and the row still scrolls.
- Scrolling is smooth unless the user asks for reduced motion. On right-to-left pages the fade and the arrow positions are mirrored.

## Common Mistakes

### HIGH: Marking the current chip with a class

Wrong:

```tsx
<a href={`/blog/${category}/`} className={category === current ? "chip chip-active" : "chip"}>
  {category}
</a>
```

Correct:

```tsx
<a href={`/blog/${category}/`} aria-current={category === current ? "page" : undefined}>
  {category}
</a>
```

The row only looks for `aria-current` and `aria-pressed="true"`. With a class, `data-state` or `aria-selected`, it never scrolls, and a current chip past the edge stays hidden behind the fade. Style the current chip from the same attribute, for example with Tailwind's `aria-[current=page]:` variant.

### HIGH: Leaving out the stylesheet

`ScrollChipRow` ships no styles in JavaScript. Without `@r_masseater/react-ui/skerm.css` (directly or through `@r_masseater/react-ui/theme.css`) the list does not scroll sideways, there is no fade, and the arrow buttons are always shown.

### MEDIUM: Setting the fade width on an ancestor

`--skerm-fade-size` set on `:root` or a wrapper has no effect, because the scroller declares its own value. Set it on `[data-slot="skerm-scroller"]`.

## Completion

- The chips sit on one line and scroll sideways; the edges fade while more chips lie beyond them.
- Load a page whose current chip lies past the right edge: after load it is visible, near the middle of the row.
- Change the current chip (navigate, or press a filter): the row scrolls to it if it was hidden.
- With a mouse, an arrow appears at an edge only while there is more to scroll that way.

If the row does not scroll to the current chip, inspect the chip in the browser and confirm that it carries `aria-current` (not `"false"`) or `aria-pressed="true"`.

## 出典

- [ScrollChipRow](../../src/scroll-chip-row/scroll-chip-row.tsx)
- [where the row scrolls to](../../src/scroll-chip-row/chip-offset.ts)
- [the arrow buttons](../../src/scroll-chip-row/chip-row-arrow.tsx)
- [the stylesheet](../../src/skerm.css)
- [the theme's colors for the row](../../src/theme.css)
