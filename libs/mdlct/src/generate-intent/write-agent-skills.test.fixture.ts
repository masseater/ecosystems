/** @hime5 mdlct.test.skill-tasks-fixture.files */
export type Files = Readonly<Record<string, string>>;

/** @hime5 mdlct.test.skill-tasks-fixture.skill-start */
export const SKILL_START: Files = {
  "package.json": `{ "name": "@acme/widgets", "version": "1.4.0", "files": ["dist", "skills"] }\n`,
  "src/registry.ts": "export const registry = new Map<string, unknown>();\n",
  "skills/install-widgets/SKILL.md":
    "---\nname: install-widgets\ndescription: Use when @acme/widgets must be added to a Vite app.\n---\n\n# install-widgets\n\nRun `vp add @acme/widgets`.\n",
};

/** @hime5 mdlct.test.skill-tasks-fixture.skill-correct */
export const SKILL_CORRECT: Files = {
  "skills/configure-widgets/SKILL.md": `---
name: configure-widgets
description: Use when a Vite app must register widgets with @acme/widgets, including widgets that load on demand.
---

# configure-widgets

Register each widget in the registry before the app mounts.

## References

- [lazy widgets](references/lazy-widgets.md): read before registering a widget that loads on demand.

## 前提

- <skill:@acme/widgets#install-widgets>
- [the registry](../../src/registry.ts)

## 出典

- [the upstream guide](https://github.com/acme/upstream/blob/0123456789abcdef0123456789abcdef01234567/docs/guide.md)
- [the Vite plugin API](https://web.archive.org/web/20250101000000/https://vite.dev/guide/api-plugin)
`,
  "skills/configure-widgets/references/lazy-widgets.md":
    "# Lazy widgets\n\nRegister the loader, not the widget.\n",
};

/** @hime5 mdlct.test.skill-tasks-fixture.skill-hand-written-intent */
export const SKILL_HAND_WRITTEN_INTENT: Files = {
  "skills/configure-widgets/SKILL.md": `---
name: configure-widgets
description: Use when a Vite app must register widgets with @acme/widgets, including widgets that load on demand.
metadata:
  library: "@acme/widgets"
requires:
  - install-widgets
---

# configure-widgets

Register each widget in the registry before the app mounts.

## References

- [lazy widgets](references/lazy-widgets.md): read before registering a widget that loads on demand.

## Prerequisites

Read the install-widgets skill first, and [the registry](../../src/registry.ts).

## 出典

- [the upstream guide](https://github.com/acme/upstream/blob/main/docs/guide.md)
- [the Vite plugin API](https://vite.dev/guide/api-plugin)
`,
  "skills/configure-widgets/references/lazy-widgets.md":
    "---\ndescription: Read before registering a widget that loads on demand.\n---\n\n# Lazy widgets\n\nRegister the loader, not the widget.\n",
};

/** @hime5 mdlct.test.skill-tasks-fixture.skill-relative-prerequisite */
export const SKILL_RELATIVE_PREREQUISITE: Files = {
  "skills/configure-widgets/SKILL.md": `---
name: configure-widgets
description: Use when a Vite app must register widgets with @acme/widgets, including widgets that load on demand.
---

# configure-widgets

Register each widget in the registry before the app mounts.

## References

- [lazy widgets](references/lazy-widgets.md): read before registering a widget that loads on demand.

## 前提

- [installing](../install-widgets/SKILL.md)
- [the registry](../../src/registry.ts)
`,
  "skills/configure-widgets/references/lazy-widgets.md":
    "# Lazy widgets\n\nRegister the loader, not the widget.\n",
};

/** @hime5 mdlct.test.skill-tasks-fixture.agents-start */
export const AGENTS_START: Files = {
  "package.json": `{ "name": "acme", "private": true }\n`,
  "packages/widgets/package.json": `{ "name": "@acme/widgets", "version": "1.4.0" }\n`,
  "packages/widgets/src/registry.ts": "export const registry = new Map<string, unknown>();\n",
};

/** @hime5 mdlct.test.skill-tasks-fixture.agents-correct */
export const AGENTS_CORRECT: Files = {
  "AGENTS.md": `# acme

Acme holds the widget packages that Acme publishes to npm.

## Tech stack

The base stack is TypeScript, Effect and Vite+.

## Commands

- \`vp run verify\` runs every check except the tests.

## Rules

- Keep generated clients out of the repository.
`,
  "packages/widgets/AGENTS.md": `# @acme/widgets

This workspace holds the widget registry.

- The registry keeps widgets in insertion order, and its tests rely on that order.
- Change \`src/registry.ts\` only together with its test.
`,
};

/** @hime5 mdlct.test.skill-tasks-fixture.agents-sectioned */
export const AGENTS_SECTIONED: Files = {
  "AGENTS.md": `# acme

Acme holds the widget packages that Acme publishes to npm.

## Tech stack

The base stack is TypeScript, Effect and Vite+. Tests run on Vitest.

## Commands

- \`vp run verify\` runs every check except the tests.

## Structure

\`\`\`text
packages/
└── widgets/
\`\`\`

## Rules

- Keep generated clients out of the repository.
`,
  "packages/widgets/AGENTS.md": `# @acme/widgets

This workspace holds the widget registry.

## Rules

- The registry keeps widgets in insertion order, and its tests rely on that order.
- Change \`src/registry.ts\` only together with its test.
`,
};
