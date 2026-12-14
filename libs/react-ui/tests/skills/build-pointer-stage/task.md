# Task: a hero whose title follows the pointer

The landing page of a React site on the shared look of `@r_masseater/react-ui` needs a hero that shows a name whose letters react to the pointer, and the whole hero shifts with the pointer while it is over the hero.
Write `hero.tsx`, exporting `Hero({ name })`.

## Starting files and grading

There are no starting files besides the installed package.

[The task check](../../../src/skill-tasks.test.ts) imports the solution as a module through the `virtual:skill-task/` plugin of the package's Vite config, which takes the fixture string encoded in the module id, renders `Hero` for a nine-letter name into happy-dom, requires each letter's index and the letter count on the title, then moves a pointer over the stage and away and requires the pointer position and `data-pointer` to be set and cleared on the stage.
`STAGE_CORRECT` in [the fixture](../../../src/skill-tasks.test.fixture.ts) passes; `STAGE_WITHOUT_COUNT` fails on the missing count, and `STAGE_VIEWPORT_ON_STAGE`, which puts the viewport handlers on a stage without layers, fails because nothing is written.
To grade another attempt, add its source as a constant of the fixture and a case that expects it to pass.
