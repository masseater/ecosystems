# Build the handbook site

Build a two-page site called Handbook. The first page, Overview, says what the handbook is for and links to the second page, Steps, with the words "the steps". In the sidebar, Steps stands under a heading called Work. The site must build with the package's command.

Write the outline as `outline.ts` and the pages as `overview.md` and `steps.md` with `@r_masseater/calduren` installed.

## Check

[The task check](../../../src/site/skill-tasks.test.ts) builds the outline and reports a problem when it does not build, when the page of the steps is missing, when the sidebar has no Work heading, or when the first page does not link to the steps. It passes the expected solution ([correct.txt](correct.txt) with [overview.md](overview.md) and [steps.md](steps.md)) and rejects an outline that leaves out a linked page ([unlisted-page.txt](unlisted-page.txt)) and one without the heading ([no-group.txt](no-group.txt)). To grade a consumer's outline, copy it into this directory under a new name and grade that name in the test.
