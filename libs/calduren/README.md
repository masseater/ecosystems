# @r_masseater/calduren

Builds a documentation site or a slide deck from a folder of plain files. You write the text and one outline; calduren supplies the sidebar, table of contents, page links, code colors, speaker notes and light and dark themes.

It requires Node.js 26 or later.

```sh
vp add @r_masseater/calduren
```

## Core Concepts

- **Outline**: one file in narrowed TypeScript that names the document and lists its pages in order.
- **Page**: one entry of the outline. It points at a Markdown file for a site or at an HTML file for a slide, relative to the folder of the outline.
- **Group**: a heading in the sidebar with the pages under it. The title of a group is optional.

## Write an outline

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

The file is read, not run. Only one import from `@r_masseater/calduren` and one `export default outline({ ... })` are allowed, with literals, arrays and objects inside. Anything else is reported with its line and column. `calduren guide` prints these forms and the JSON Schema of the outline. The file may have any name.

## Build a site

```sh
calduren pages outline.ts dist
```

It writes one HTML file per page, with the first page as `index.html`, and copies linked images to `assets/`. It prints the paths as JSON.

Pages are GitHub Flavored Markdown with `> [!NOTE]` callouts and `mermaid` code blocks. Raw HTML is shown as text. A link to another page is written as a relative path to its `.md` file. The build fails when a page is missing, when a link points at a page that the outline does not list or at a heading that is not there, or when a code block names no language that can be colored.

## Build a slide deck

```sh
calduren slides outline.ts dist --pdf
calduren preview outline.ts preview.png
```

`slides` writes one self-contained `index.html`, the speaker notes as `script.md` and, with `--pdf`, `slides.pdf`. `preview` draws every slide as tiles in one PNG.

Each slide is one `<section>` of 1920×1080 pixels. An `<aside class="notes">` inside it holds the speaker notes. A `deck.css` next to the outline styles the slides.

`--pdf` and `preview` need [Playwright](https://playwright.dev) with its Chromium, an optional peer dependency.

## Agent skills

The package ships an agent skill in `skills/`. Add `permissions: { "@r_masseater/calduren": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links it into the skill directories of your agents.

## License

[MIT](LICENSE)
