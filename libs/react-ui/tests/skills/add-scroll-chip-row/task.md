# Task: a category row that keeps the current category in view

A blog built with React and Vite has more categories than fit across a phone screen.
Write `category-chips.tsx`, exporting `CategoryChips({ categories, current })`, that shows every category as a link to `/blog/<category>/` in one row that scrolls sideways with `@r_masseater/react-ui`.
When a page opens on a category far down the list, that category must be visible without the reader scrolling, and it must come back into view when the current category changes.

## Starting files and grading

There are no starting files besides the installed package.

[The task check](../../../src/skill-tasks.test.ts) renders `CategoryChips` with twelve categories and the tenth one current into happy-dom, scrolls the row away, renders it again with the third category current, copies the changed attributes onto the mounted row as React would, and requires the row to scroll back to the current chip. The check loads each solution as a module through the `virtual:skill-task/` plugin of the package's Vite config, which takes the fixture string encoded in the module id. There is no `react-dom` in this package, so the check calls the components itself and lets `useCallback` return its callback.
`CHIPS_CORRECT` in [the fixture](../../../src/skill-tasks.test.fixture.ts) passes; `CHIPS_CLASS_ONLY`, which marks the current category with a class instead of `aria-current`, fails because the row never scrolls.
To grade another attempt, add its source as a constant of the fixture and a case that expects the row to scroll.
