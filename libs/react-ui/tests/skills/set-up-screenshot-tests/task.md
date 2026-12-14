# Task: screenshot tests that match on every machine

A Vite+ workspace that draws React components should get Vitest browser tests that compare screenshots, at a viewport of 800 by 600, for the files `src/**/*.screen.test.tsx`, and the screenshots must not change between machines because of fonts.
Write the workspace's `vite.config.ts` with `@r_masseater/react-ui`.

## Starting files and grading

There are no starting files besides the installed packages.

[The task check](../../../src/skill-tasks.test.ts) imports the config as a module through the `virtual:skill-task/` plugin of the package's Vite config, which takes the fixture string encoded in the module id and requires the include pattern together with the enabled headless browser, the Chromium instance on the Chrome channel and the viewport.
`SCREENS_CORRECT` in [the fixture](../../../src/skill-tasks.test.fixture.ts) passes; `SCREENS_SPREAD`, which spreads the browser config and then sets its own `test` key, fails because the browser settings are gone.
The check does not start Chrome. To grade another attempt, add its config as a constant of the fixture and a case that expects it to pass.
