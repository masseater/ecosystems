# Task: add a skill for registering widgets

The package `@acme/widgets` lints its Markdown with y8 and `extends: [recommended(), mdlct()]`, and it already ships a skill for installing the package.
Add a skill named `configure-widgets` for agents that register widgets in a Vite app.

- Agents must read the existing install skill before this one.
- The skill cites `src/registry.ts`, the upstream guide on GitHub at commit `0123456789abcdef0123456789abcdef01234567` (`docs/guide.md` of `acme/upstream`), and the Vite plugin API page.
- Detail about widgets that load on demand goes in a separate file that agents read only when they need it.

y8 must report no error for any file under `skills/`, and when the package is packed the new skill must declare the install skill as required and `src/registry.ts` as a source.

## Starting files and grading

The starting files are `SKILL_START` in [the fixture](../../../src/generate-intent/write-agent-skills.test.fixture.ts).

[The task check](../../../src/generate-intent/write-agent-skills.test.ts) lays a solution over those files, lints them with `recommended()` and `mdlct()`, and runs the Intent frontmatter writer on the new skill. `SKILL_CORRECT` passes; `SKILL_HAND_WRITTEN_INTENT` (Intent fields written by hand, a `## Prerequisites` section that names the skill, a branch link, an unarchived page and a reference with frontmatter) and `SKILL_RELATIVE_PREREQUISITE` (the prerequisite linked by path) fail. To grade another attempt, add its files as a constant of the fixture and a case that expects an empty list of problems.
