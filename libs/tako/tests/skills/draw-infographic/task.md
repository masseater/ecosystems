# Draw the admission figure

Draw a figure for the review page of a chat bot. A member sends a message through Discord to the gateway, and the gateway checks whether the member is allowed. An allowed message is stored, at a cost of $0.002 a message; any other message is dropped, for free. Give every element an icon. The figure must render to SVG in both the light and the dark theme, on a page the size of the drawing.

Write it as `figure.tako.ts` with `@r_masseater/tako` installed, and render it with the package's command.

## Check

[The task check](../../../src/skill-tasks.test.ts) renders a solution in both themes and reports a problem when it does not render, when the page is not sized to the drawing, when the dark file has no dark background, or when fewer than six icons are drawn. It passes the expected solution ([correct.tako.txt](correct.tako.txt)) and rejects a figure without icons ([no-icons.tako.txt](no-icons.tako.txt)) and one with a kind that does not exist ([unknown-kind.tako.txt](unknown-kind.tako.txt)). To grade a consumer's `figure.tako.ts`, copy it into this directory under a new name and grade that name in the test.
