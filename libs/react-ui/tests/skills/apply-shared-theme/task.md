# Task: give a Vite React app the shared look with dark mode

A React app built with Vite and Tailwind CSS 4 should use the buttons, tables and colors of `@r_masseater/react-ui`, and follow the system's light or dark appearance.
Write the app stylesheet `app.css` and the browser entry `main.ts`, which runs when the page loads.

## Starting files and grading

There are no starting files besides the installed packages.

[The task check](../../../src/skill-tasks.test.ts) compiles the stylesheet with Tailwind's `compile` against the package's own stylesheets and Tailwind's `index.css` (the `tw-animate-css`, Roboto Flex and page-transition stylesheets, which define none of the checked rules, are given as empty files), and requires the color utilities, the shared utilities, the display font, the `.dark` tokens and a `dark:` variant bound to the `.dark` class.
It then imports the entry, as a module through the `virtual:skill-task/` plugin of the package's Vite config, which takes the fixture string encoded in the module id, with a dark system scheme and requires `.dark` on `<html>`, and its removal after the scheme turns light.
In [the fixture](../../../src/skill-tasks.test.fixture.ts), `THEME_CSS_CORRECT` and `THEME_MAIN_CORRECT` pass; `THEME_CSS_WITHOUT_STYLES` (plain Tailwind and `theme.css`) misses the shared utilities and the display font, `THEME_CSS_WITHOUT_THEME` fails to build, and `THEME_MAIN_MEDIA_ONLY` never sets `.dark`.
To grade another attempt, add its files as constants of the fixture and cases that expect them to pass.
