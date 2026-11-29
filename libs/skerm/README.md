# @r_masseater/skerm

A horizontally scrolling row of chips for React. The chip that is current scrolls into view, the edges of the row fade where more chips are hidden, and arrow buttons page through the row when the device has a pointer that can hover.

```sh
vp add @r_masseater/skerm react effect
```

`react` and `effect` are peer dependencies.

## Use it

Import the stylesheet once, and put the chips in `ScrollChipRow`. A chip is current when it has `aria-current` (other than `"false"`) or `aria-pressed="true"`.

```tsx
import { ScrollChipRow } from "@r_masseater/skerm";

import "@r_masseater/skerm/skerm.css";

export const Kinds = () => (
  <ScrollChipRow label="Kinds">
    <li>
      <button aria-pressed="true" type="button">
        All
      </button>
    </li>
    <li>
      <button aria-pressed="false" type="button">
        Music
      </button>
    </li>
  </ScrollChipRow>
);
```

`label` becomes the `aria-label` of the `nav` that wraps the row. The children are the items of a list.

## Colors

The arrow buttons read four custom properties. Set them on `[data-slot="skerm-row"]`, or on an ancestor, to match your theme.

| Property             | Default                          | Used for                |
| -------------------- | -------------------------------- | ----------------------- |
| `--skerm-surface`    | `Canvas`                         | The button background   |
| `--skerm-on-surface` | `CanvasText`                     | The arrow               |
| `--skerm-border`     | `GrayText`                       | The button outline      |
| `--skerm-hover`      | 8% of `CanvasText` over `Canvas` | The background on hover |

The fade and the arrows follow the scroll position through CSS scroll-driven animations, so they need no script and cost no layout work while scrolling.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/skerm": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.
