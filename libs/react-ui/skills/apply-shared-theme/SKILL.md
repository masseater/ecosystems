---
name: apply-shared-theme
description: Use when a React app built with Vite and Tailwind CSS 4 should take masseater's shared look from @r_masseater/react-ui, or when its components render unstyled, the CSS build fails on an unknown utility, or dark mode does not switch. Covers wiring styles.css and theme.css into the app stylesheet, following the system color scheme, and building pages from Button, badgeOf, Table, Heading, PageHeader, PageFooter, the input and select classes, and NextPageTrigger for loading the next page while scrolling. Not for the scrolling chip row, screenshot tests or the pointer-driven hero.
---

# apply-shared-theme

The shared look is two stylesheets and a set of React components whose classes are Tailwind CSS 4 utilities. The app stylesheet imports both stylesheets, the browser entry turns on dark mode, and pages use the components.

## Setup

```sh
vp add @r_masseater/react-ui react react-dom effect tailwindcss tw-animate-css @fontsource-variable/roboto-flex class-variance-authority clsx tailwind-merge radix-ui
vp add -D @tailwindcss/vite
```

Every package after `effect` is an optional peer dependency of `@r_masseater/react-ui`; install the ones above for the stylesheets and the components. The Button module imports `radix-ui` even when `asChild` is not used.

Add the Tailwind plugin to the Vite config:

```ts
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [tailwindcss()],
});
```

Write the app stylesheet with both imports, the class-based dark variant and the page colors:

```css
@import "@r_masseater/react-ui/styles.css";
@import "@r_masseater/react-ui/theme.css";

@custom-variant dark (&:is(.dark *));

@layer base {
  body {
    @apply bg-background text-foreground;
  }
}
```

- `styles.css` imports `tailwindcss`, `tw-animate-css` and Roboto Flex (the `font-display` family), turns on cross-document view transitions, registers the package's built components as a Tailwind source so their classes are generated, and adds the shared utilities (`glass-surface`, `nudge-forward`, `nudge-back`, `stage-link`, `vt-*`). Do not import `tailwindcss` or `tw-animate-css` again.
- `theme.css` holds the color tokens (light on `:root`, dark under `.dark`), maps them to Tailwind colors and radii (`bg-primary`, `text-muted-foreground`, `rounded-lg`), and imports the chip row stylesheet with its colors.
- The components use `dark:` classes. The `@custom-variant` line makes them follow the same `.dark` class as the tokens instead of the media query.

Turn on dark mode in the browser entry, before rendering:

```tsx
import { followColorScheme } from "@r_masseater/react-ui/color-scheme";
import { createRoot } from "react-dom/client";

import { App } from "./app.tsx";

import "./app.css";

followColorScheme();

const container = document.querySelector("#root");
if (container !== null) {
  createRoot(container).render(<App />);
}
```

`followColorScheme()` puts the `dark` class on `<html>` while the system prefers a dark scheme and updates it when the system changes. `theme.css` has no media query, so without this call the app stays light. It reads `matchMedia` and `document`, so call it in browser code only, never during server rendering.

## Core Patterns

### Buttons and links that look like buttons

```tsx
import { Button } from "@r_masseater/react-ui/button";
import type { ReactNode } from "react";

export const Actions = (): ReactNode => (
  <form method="post" className="flex gap-2">
    <Button type="submit">Save</Button>
    <Button variant="outline" onClick={() => history.back()}>
      Cancel
    </Button>
    <Button asChild variant="link">
      <a href="/help">Help</a>
    </Button>
  </form>
);
```

- `variant`: `default`, `destructive`, `outline`, `secondary`, `ghost`, `link`. `size`: `default`, `xs`, `sm`, `lg`, `icon`, `icon-xs`, `icon-sm`, `icon-lg`.
- `Button` renders `type="button"` unless the props say otherwise, so a submit button needs `type="submit"`.
- `asChild` puts the button classes on the single child (a link, a router link) instead of rendering a `<button>`.
- For the classes alone, `buttonVariants({ variant, size })` from `@r_masseater/react-ui/button-variants`.

### Badges with the app's own variants

```tsx
import { badgeOf } from "@r_masseater/react-ui/badge";

export const StatusBadge = badgeOf({
  base: "inline-flex w-fit items-center rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap",
  variants: {
    published: "bg-primary text-primary-foreground",
    draft: "bg-secondary text-secondary-foreground",
  },
  fallback: "draft",
});
```

`badgeOf` returns a component; create it once at module level, not inside a render. `<StatusBadge variant={post.status}>` renders a `<span>`; a missing or `null` variant uses `fallback`. The classes live in the app's own source, so Tailwind generates them.

### Tables

```tsx
import { ColumnHeadings, Table, TableBody, TableCell, TableRow } from "@r_masseater/react-ui/table";
import type { ReactNode } from "react";

type Release = Readonly<{ version: string; date: string }>;

export const Releases = ({ releases }: Readonly<{ releases: readonly Release[] }>): ReactNode => (
  <Table label="Releases">
    <ColumnHeadings
      variant="tinted"
      columns={[{ label: "Version" }, { label: "Date", className: "w-32" }]}
    />
    <TableBody>
      {releases.map((release) => (
        <TableRow key={release.version}>
          <TableCell>{release.version}</TableCell>
          <TableCell>{release.date}</TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
);
```

- `Table` takes exactly one of `label` or `labelledBy` (the id of a visible heading); TypeScript rejects neither or both. It wraps the table in a focusable `<section>` that scrolls sideways, so keyboard users can scroll a wide table. `containerClassName` styles that wrapper, `className` the table.
- `ColumnHeadings` renders the header row with `scope="col"`. Its React keys are the labels; give `key` when two columns share a label.
- Head variants: `plain` (default), `tinted`, `ruled`, `compact`. `TableHeader`, `TableHead`, `TableCaption` are there for hand-built headers.

### Page headers, section headings and footers

```tsx
import { Heading } from "@r_masseater/react-ui/heading";
import { PageFooter } from "@r_masseater/react-ui/page-footer";
import { PageHeader } from "@r_masseater/react-ui/page-header";
import type { ReactNode } from "react";

export const PostsPage = ({
  count,
  children,
}: Readonly<{ count: number; children: ReactNode }>): ReactNode => (
  <>
    <PageHeader layout="bar" title="Posts">
      <a href="/feed.xml">Feed</a>
    </PageHeader>
    <main>
      <Heading variant="marked" count={count}>
        Latest
      </Heading>
      {children}
    </main>
    <PageFooter variant="rule">© masseater</PageFooter>
  </>
);
```

- `PageHeader`: `layout` is `stacked` (large title above the children) or `bar` (title and children on one line); `title` becomes the page's `<h1>`.
- `Heading` always renders an `<h2>`. `variant` is `marked` (accent bar, count in a pill) or `ruled` (underline, muted count); `count` is optional.
- `PageFooter`: `variant` is `rule` (top border, centered column), `links` (centered row) or `credit` (small end-aligned line).

### Inputs and selects

There are no input components; use the class strings on native elements, and merge extra classes with `cn` (later classes win over conflicting earlier ones):

```tsx
import { cn } from "@r_masseater/react-ui/cn";
import { INPUT_CLASS } from "@r_masseater/react-ui/input-class";
import { NATIVE_SELECT_CLASS } from "@r_masseater/react-ui/native-select-class";

export const Search = () => (
  <div className="flex gap-2">
    <input type="search" name="q" aria-label="Search" className={cn(INPUT_CLASS, "max-w-xs")} />
    <select name="sort" aria-label="Sort" className={NATIVE_SELECT_CLASS}>
      <option value="new">Newest</option>
      <option value="old">Oldest</option>
    </select>
  </div>
);
```

### Load the next page while scrolling

```tsx
import { NextPageTrigger } from "@r_masseater/react-ui/next-page-trigger";
import { useCallback } from "react";
import type { ReactNode } from "react";

export const Feed = ({
  items,
  hasMore,
  loading,
  loadMore,
}: Readonly<{
  items: readonly string[];
  hasMore: boolean;
  loading: boolean;
  loadMore: () => void;
}>): ReactNode => {
  const onVisible = useCallback(() => {
    if (!loading) {
      loadMore();
    }
  }, [loading, loadMore]);
  return (
    <>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      {hasMore ? <NextPageTrigger onVisible={onVisible} /> : null}
    </>
  );
};
```

`NextPageTrigger` is a 1px element after the list. It calls `onVisible` each time it comes within one viewport height below the visible area. It creates a new observer whenever `onVisible` changes identity, and a new observer reports at once if the trigger is still in range, so keep the callback stable, skip calls while a page is loading, and stop rendering the trigger after the last page.

### Page transitions

`styles.css` enables cross-document view transitions for same-origin navigations between pages that load it, unless the user asks for reduced motion. The page itself does not animate. `vt-site-name` gives an element a fixed transition name, so the site name on one page moves to its place on the next; a named element found only on the old page drifts out, and one found only on the new page drifts in. `vt-backdrop` keeps a backdrop still across the navigation.

## Common Mistakes

### HIGH: Importing styles.css without theme.css

```css
@import "@r_masseater/react-ui/styles.css";
```

The build fails with ``Cannot apply unknown utility class `bg-background/35` ``, because `styles.css` applies color utilities that only `theme.css` defines. Import both.

### HIGH: Importing theme.css with plain Tailwind instead of styles.css

```css
@import "tailwindcss";
@import "@r_masseater/react-ui/theme.css";
```

The colors exist, but the package's components are not a Tailwind source, so classes that only they use are never generated, and `font-display`, the animations, `glass-surface` and the page transitions are missing. Import `styles.css` instead of `tailwindcss`.

### HIGH: Expecting dark mode without followColorScheme

`theme.css` switches tokens only under the `.dark` class. Without `followColorScheme()` in the browser entry the app stays light on a dark system, while components' `dark:` classes (without the `@custom-variant` line) follow the media query, which mixes dark details into a light page.

### MEDIUM: Passing an inline callback to NextPageTrigger

`<NextPageTrigger onVisible={() => loadMore()} />` builds a new observer on every render, and each new observer reports again while the trigger is in range, so the same page is requested several times. Use `useCallback` and ignore calls while loading.

### MEDIUM: A submit button that does not submit

`<Button>Save</Button>` inside a form renders `type="button"`. Pass `type="submit"`.

## Completion

- The dev server and `vp build` compile the app stylesheet without errors.
- A `<Button>` shows the primary color, and `<Button variant="outline">` a border.
- With the system in dark mode `<html>` has the `dark` class and the page is dark; switching the system scheme switches the page without a reload.
- Every `Table` has a `label` or `labelledBy`, and submit buttons pass `type="submit"`.

## 出典

- [the stylesheet with Tailwind, fonts and utilities](../../src/styles.css)
- [the color tokens](../../src/theme.css)
- [page transitions](../../src/view-transition.css)
- [followColorScheme](../../src/color-scheme.ts)
- [Button](../../src/ui/button.tsx) and [its variants](../../src/button-variants.ts)
- [badgeOf](../../src/ui/badge.tsx)
- [Table](../../src/ui/table/table.tsx), [ColumnHeadings](../../src/ui/table/column-headings.tsx) and [the table classes](../../src/table-class.ts)
- [Heading](../../src/heading.tsx) and [its classes](../../src/heading-class.ts)
- [PageHeader](../../src/page-header.tsx) and [PageFooter](../../src/page-footer.tsx)
- [INPUT_CLASS](../../src/input-class.ts), [NATIVE_SELECT_CLASS](../../src/native-select-class.ts) and [cn](../../src/cn.ts)
- [NextPageTrigger](../../src/next-page-trigger.tsx)
