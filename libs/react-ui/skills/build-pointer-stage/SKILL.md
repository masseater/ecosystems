---
name: build-pointer-stage
description: Use when building a landing hero or title screen in a React site on masseater's shared look where the backdrop, title, spotlight and links shift with the pointer, the title's letters grow heavier near the pointer and wave while it is away, and a still gradient stands in for the animated backdrop under reduced motion. Covers the stage classes of the package's shared stylesheet, followPointer and followViewportPointer with their release handlers, toWavyLetters, backdropPalette and the Content-Security-Policy hash for the backdrop shader's style. Not for ordinary page headers or hover effects on single elements.
---

# build-pointer-stage

The stage is CSS in the shared stylesheet driven by two custom properties: `--mx` and `--my`, the pointer's position as a ratio from 0 to 1 (0.5 is the center). The pointer helpers write them; the classes read them. Build the markup with the stage classes, attach the helpers to the element that carries `.stage`, and set the letter count for the title.

## 前提

- <skill:@r_masseater/react-ui#apply-shared-theme>
- [the stage classes](../../src/styles.css)
- [the pointer helpers](../../src/pointer.ts)
- [toWavyLetters](../../src/to-wavy-letters.ts)
- [the backdrop palette and style hash](../../src/backdrop-palette.ts)
- [the test that derives the style hash](../../src/backdrop-palette.test.ts)

## Setup

The stage classes come from `@r_masseater/react-ui/styles.css`, so the app stylesheet must import it as the prerequisite skill describes. The letters' weight moves along the `wght` axis of Roboto Flex, which `styles.css` loads as `font-display`.

```tsx
import { backdropPalette } from "@r_masseater/react-ui/backdrop-palette";
import { followPointer, releasePointer } from "@r_masseater/react-ui/pointer";
import { toWavyLetters } from "@r_masseater/react-ui/to-wavy-letters";
import type { CSSProperties, ReactNode } from "react";

const still: CSSProperties = {
  "--still-base": backdropPalette.base,
  "--still-sky": backdropPalette.sky,
  "--still-pink": backdropPalette.pink,
  "--still-amber": backdropPalette.amber,
  "--still-indigo": backdropPalette.indigo,
  "--still-mint": backdropPalette.mint,
};

export const Hero = ({
  name,
  links,
}: Readonly<{
  name: string;
  links: readonly Readonly<{ label: string; href: string }>[];
}>): ReactNode => {
  const letters = toWavyLetters(name);
  return (
    <section
      className="stage relative grid min-h-dvh place-items-center overflow-hidden"
      onPointerMove={followPointer}
      onPointerLeave={releasePointer}
    >
      <div
        aria-hidden="true"
        className="stage-backdrop stage-backdrop-still vt-backdrop absolute"
        style={still}
      />
      <div
        aria-hidden="true"
        className="stage-spotlight pointer-events-none fixed top-0 left-0 rounded-full"
      />
      <div className="relative flex flex-col items-center gap-10">
        <h1
          aria-label={name}
          className="stage-title vt-site-name font-display text-7xl"
          style={{ "--n": letters.length }}
        >
          {letters.map(({ key, letter, style }) => (
            <span key={key} aria-hidden="true" className="stage-letter inline-block" style={style}>
              {letter}
            </span>
          ))}
        </h1>
        <nav className="stage-links flex gap-6">
          {links.map((link) => (
            <a key={link.href} className="stage-link" href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </section>
  );
};
```

Importing the module of `toWavyLetters` adds `--*` custom properties to React's `CSSProperties`, so `style={{ "--n": ... }}` and the `still` object type-check.

## Core Patterns

### Put each class on the right element

| Class                  | Element                                        | What it does                                                                                             |
| ---------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `stage`                | The element that receives pointer events       | Declares `--mx: 0.5`, `--my: 0.5` and the easing; everything below reads them                            |
| `stage-backdrop`       | The backdrop layer, positioned absolutely      | Moves against the pointer and zooms in as the pointer leaves the center; fades in a `<canvas>` inside it |
| `stage-backdrop-still` | The same layer                                 | Draws a gradient from the `--still-*` colors                                                             |
| `stage-spotlight`      | A layer at the top-left corner of the viewport | Follows the pointer as a soft light                                                                      |
| `stage-title`          | The title                                      | Tilts in 3D toward the pointer                                                                           |
| `stage-letter`         | Each letter                                    | Grows heavier near the pointer; waves while the pointer is away                                          |
| `stage-links`          | The links' container                           | Shifts with the pointer                                                                                  |

`.stage` declares its own `--mx` and `--my`, so the values must be written on the `.stage` element itself; values set on an outer element are hidden by it.

### Choose the pointer helpers

- `followPointer` and `releasePointer` go on the `.stage` element as `onPointerMove` and `onPointerLeave`. They measure the pointer against that element's box, write `--mx` and `--my` on it and set `data-pointer`; the release puts both back to 0.5 and removes `data-pointer`.
- `followViewportPointer` and `releaseStageLayers` are for a listener on an outer element, such as a layout that holds the stage. They measure against the viewport and write to every descendant with a `data-stage-layer` attribute, never to the listening element. Put `data-stage-layer` on each `.stage` element.

While `data-pointer` is absent from a `.stage` element, its letters run the idle wave; once the pointer moves over it, they follow the pointer instead.

### Split the title into letters and count them

`toWavyLetters(text)` returns one entry per code point with a `key`, the `letter`, and `style` holding `--i` (the index). Each letter's weight depends on its position `--i` within `--n` letters, so set `--n` to the number of letters on an ancestor of the letters, as the title does in Setup. Keep the full text on the title with `aria-label` and hide the single letters, so a screen reader reads one word.

### Give the backdrop its colors and its policy

`backdropPalette` holds the colors of the backdrop (`base`, `sky`, `pink`, `amber`, `indigo`, `mint`). Use them for the animated backdrop drawn into a `<canvas>` inside `.stage-backdrop`, and set the `--still-*` properties from them as in Setup, so the still gradient matches. Under reduced motion the backdrop, the title and the links stop moving, the letters stop waving, and the canvas is hidden, which leaves the still gradient.

Paper Shaders (`@paper-design/shaders`) adds a `<style data-paper-shader>` element to `<head>` when it mounts. A Content-Security-Policy without `'unsafe-inline'` for styles must list `BACKDROP_STYLE_HASH` in `style-src`; the constant is already quoted:

```ts
import { BACKDROP_STYLE_HASH } from "@r_masseater/react-ui/backdrop-palette";

export const styleSource = `style-src 'self' ${BACKDROP_STYLE_HASH}`;
```

The hash is the SHA-256 of the style that the version of Paper Shaders the package is tested with adds. If the console reports a blocked inline style after Paper Shaders is updated, the hash no longer matches that version.

## Common Mistakes

### HIGH: Leaving out the letter count

Without `--n` on an ancestor, the weight calculation of every letter is invalid, so the letters never grow heavier under the pointer. Set `style={{ "--n": letters.length }}` on the title.

### HIGH: Writing the pointer position on the wrong element

`followPointer` on a wrapper around `.stage` writes `--mx` and `--my` on the wrapper, and `.stage` hides them with its own 0.5. `followViewportPointer` on the `.stage` element itself writes nothing, because it writes only to `data-stage-layer` descendants. Put `followPointer` on `.stage`, or `followViewportPointer` on the outer element with `data-stage-layer` on `.stage`.

### MEDIUM: Stage classes without styles.css

With only `theme.css` and plain Tailwind, none of the `stage*` classes exist and the hero is static. Import `styles.css` as the prerequisite skill describes.

## Completion

- Moving the pointer over the stage tilts the title, shifts the backdrop and the links, and the letters nearest the pointer become heavier; the element carries `data-pointer` and `--mx`/`--my` in the inspector.
- When the pointer leaves, everything eases back to the center and the letters wave.
- With reduced motion turned on, the backdrop, title and links stay put, the letters do not wave, and the still gradient shows.
- With the site's Content-Security-Policy applied, the console reports no blocked style.
