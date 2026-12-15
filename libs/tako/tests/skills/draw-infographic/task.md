# Draw the admission figure

Draw a figure for the review page of a chat bot. A member sends a message through Discord to the gateway, and the gateway checks whether the member is allowed. An allowed message is stored, at a cost of $0.002 a message; any other message is dropped, for free. Give every element an icon. The figure must render to SVG in both the light and the dark theme, on a page the size of the drawing.

Write it as `figure.typ` with `@r_masseater/tako` installed, and render it with the package's command.

## Check

[The task check](../../../src/skill-tasks.test.ts) renders a solution in both themes and reports a problem when it does not render, when the page is not sized to the drawing, when the dark file has no dark background, or when fewer than six icons are drawn. It passes the expected solution ([correct.typ](correct.typ)) and rejects three mistakes the skill warns about: a one-node branch without its trailing comma ([missing-comma.typ](missing-comma.typ)), an unescaped dollar sign ([unescaped-dollar.typ](unescaped-dollar.typ)) and a figure without `#show: figure` ([no-show.typ](no-show.typ)). To grade a consumer's `figure.typ`, copy it into this directory under a new name and grade that name in the test.
