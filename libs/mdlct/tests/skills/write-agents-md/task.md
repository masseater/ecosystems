# Task: write the agent instructions of a monorepo

The repository `acme` lints its Markdown with y8 and `mdlct({ agents: { sections: [["Tech stack"], ["Commands"], ["Rules"]] } })`.
It has one workspace, `packages/widgets` (`@acme/widgets`).
Write the agent instructions of the repository and of that workspace.

- The repository is built with TypeScript, Effect and Vite+, and `vp run verify` runs every check except the tests.
- Generated clients stay out of the repository.
- In the widgets workspace, the registry keeps widgets in insertion order and its tests rely on that order.

y8 must report no error for either file.

## Starting files and grading

The starting files are `AGENTS_START` in [the fixture](../../../src/generate-intent/write-agent-skills.test.fixture.ts).

[The task check](../../../src/generate-intent/write-agent-skills.test.ts) lays a solution over those files, lints them with that config, and checks that both files exist and that the workspace file states the insertion order rule. `AGENTS_CORRECT` passes; `AGENTS_SECTIONED` (a `## Rules` section in the workspace file, a directory tree and a two-sentence tech stack in the root file) fails. To grade another attempt, add its files as a constant of the fixture and a case that expects an empty list of problems.
