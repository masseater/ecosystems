---
name: build-document
description: Use when Markdown pages must become a GitBook-style documentation site of several HTML pages, or HTML slides must become a single-file slide deck with speaker notes, a PDF and a preview image, with @r_masseater/calduren. Covers writing the outline in narrowed TypeScript, writing the pages and slides, and running the pages, slides and preview commands. Also use when calduren reports a problem in an outline, a page that the outline does not list, a code block without a language, or a missing Playwright.
---

# build-document

You write one outline that lists the pages, and the text of each page in its own file. `calduren` adds the layout, navigation and themes. Do not write layout, styles or navigation for a site yourself.

1. Write the pages: Markdown for a site, one HTML `<section>` per file for a deck.
2. Write the outline next to them.
3. Run `calduren pages` or `calduren slides`. It must exit 0 and print the written paths as JSON.
4. Look at the result as in [Completion](#completion).

## Setup

Add `@r_masseater/calduren` to the project with its package manager. It needs Node.js 26 or later and the peer dependencies `effect`, `@effect/platform-node-shared` and `@effect/sql-sqlite-node` 4. Run its command with `vp exec calduren`. `--pdf` and `preview` also need `playwright` with its Chromium.

## Core Patterns

### Write the outline

```ts
import { outline } from "@r_masseater/calduren";

export default outline({
  title: "Handbook",
  groups: [
    {
      title: "Start",
      pages: [
        {
          title: "Overview",
          file: "overview.md",
          pages: [{ title: "Details", file: "overview/details.md" }],
        },
        { title: "Steps", file: "steps.md" },
      ],
    },
  ],
});
```

- `file` is relative to the folder of the outline. List every file once.
- The first page becomes `index.html`, so put the page to read first at the top.
- The `title` of a group is optional. Leave it out for pages that need no heading.
- The outline is read, not run: one import, one `export default outline({ ... })`, and inside it only literals, arrays and objects. Variables, spreads and other calls are refused. `calduren guide` prints the JSON Schema.

### Build a site

```sh
calduren pages outline.ts dist
```

Start each page with `# Title`. Its `##` and `###` headings become the table of contents. Use GitHub Flavored Markdown with footnotes and task lists, `> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]` and `> [!CAUTION]` callouts, and `mermaid` code blocks. Link to another page with a relative path to its `.md` file, which becomes the link to its HTML file. A `#heading` link uses the heading ids of GitHub: a second `## Setup` is `#setup-1`.

### Build a slide deck

```html
<section class="problem">
  <h2>Polling every five seconds kept the database above 90% CPU</h2>
  <svg viewBox="0 0 1600 680" role="img" aria-label="CPU over a day"></svg>
  <aside class="notes"><p>What the speaker says on this slide.</p></aside>
</section>
```

```sh
calduren slides outline.ts dist --pdf
calduren preview outline.ts preview.png
```

A slide file holds one `<section>` whose only attribute may be `class`. The slide is 1920×1080 pixels. Put the styles of the deck in `deck.css` next to the outline, under `.slide`. Link images and fonts by relative path, in the HTML or in `url()` of the styles: they are stored inside the HTML. Every slide is in one HTML file, so an `id` may appear in one slide only.

## Common Mistakes

### HIGH: A link to a page that the outline does not list

`a.md links b.md, which outline.ts does not list` means the reader could not reach that page. Add it to the outline or remove the link.

### HIGH: A link to a heading that is not there

`a.md links b.md#setup, but the headings of b.md are #b, #install` means the reader would land at the top of the page instead. Use one of the ids it lists.

### HIGH: Raw HTML in a Markdown page

It is shown as text. Use Markdown, or a deck where HTML is needed.

### MEDIUM: A code block without a language

The build fails, because the block cannot be colored. Name the language after the opening fence, or write `text` for a block that is not code.

## Completion

- The command exits 0. Each problem of an outline is printed as `<file>:<line>:<column> <code> <message>`; fix every one and build again.
- Open `index.html` of a site and follow its sidebar to every page.
- For a deck, look at the PNG of `calduren preview`: no text is cut off or touches a line.

## 出典

- [README](../../README.md)
- [outline](../../src/vocabulary/index.ts), [site](../../src/site/site.ts), [slides](../../src/slides/deck.ts)
