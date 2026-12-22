# @r_masseater/calduren

This workspace builds a GitBook-style site and slide decks from an outline written in narrowed TypeScript. `src/outline/` is the `calduren` language of `@r_masseater/quorvane` and reads the outline, `src/site/` renders Markdown pages, `src/slides/` renders HTML slides, and `src/document/` holds the links, colors and HTML helpers that both share.

- Only the structure is TypeScript. Keep the text of a page in Markdown.
- The outline file may have any name. Do not add a naming rule.
- The interface text is Japanese, because the documents are.
- `src/slides/browser.ts` loads Playwright with `require`, because a global install is found through `NODE_PATH`, which `import()` ignores.
- quorvane is private and bundled into `dist`, so it stays a devDependency.
