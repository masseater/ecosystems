---
name: write-agents-md
description: Use when writing, shortening or fixing the AGENTS.md or CLAUDE.md agent instructions of a repository or of one workspace in a repository whose y8 config extends the mdlct() preset of @r_masseater/mdlct, or when y8 reports agents-md/* findings. Covers the agents options of the preset (fixed sections, commands and tech stack headings, the index skill), the different shapes of the root file and a workspace file, and what belongs in a skill or in the code instead. Not for SKILL.md files.
---

# write-agents-md

The preset checks every `AGENTS.md` and `CLAUDE.md` of the repository.
The file at the repository root describes the repository in fixed sections; a file in any other directory adds only what applies there, without sections.
Write the file in its shape, run y8, and fix each finding at its cause.

## Setup

Install y8 and the preset as for skills, and pass the root sections through the `agents` option of `mdlct()`:

```sh
vp add -D @r_masseater/y8 @r_masseater/y8-rules @r_masseater/mdlct @r_masseater/vpa @r_masseater/vpa-lintframe effect @effect/platform-node-shared
```

```ts
import { mdlct } from "@r_masseater/mdlct/y8";
import { defineConfig } from "@r_masseater/vpa";
import { y8 } from "@r_masseater/y8";
import { recommended } from "@r_masseater/y8-rules";

export default defineConfig({
  y8: {
    extends: [
      recommended(),
      mdlct({
        agents: {
          sections: [["Tech stack"], ["Commands"], ["Rules"]],
          skillNames: { index: "guide" },
        },
      }),
    ],
  },
  run: { tasks: { y8: y8().task } },
});
```

| Option       | Effect on agent instructions                                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sections`   | The level 2 headings of the root file are exactly these, in this order; each inner array lists accepted names. Without it, any sections pass.                 |
| `commands`   | Names of the commands section, which must show a command in code. Default `["Commands"]`.                                                                     |
| `stack`      | Names of the tech stack section, which must be one sentence. Default `["Tech stack"]`.                                                                        |
| `rootTitle`  | The exact level 1 title of the root file. Without it, any title passes.                                                                                       |
| `skillNames` | `index`: the one skill that may be named in prose. `names`: more skill names to forbid in prose, such as the skills of a plugin the repository does not hold. |

Run `vp exec y8` at the repository root; the task is done when it prints no error.

## Core Patterns

### Write the root file

```markdown
# acme

Acme holds the widget packages that Acme publishes to npm.
Follow `guide`, the skill that says which skills to load for each task.

## Tech stack

The base stack is TypeScript, Effect and Vite+.

## Commands

- `vp run verify` runs every check except the tests.
- `vp test run <file>` runs one test file.

## Rules

- Keep generated clients out of the repository.
```

- The first line is a level 1 title, and a paragraph that says what the repository is follows it directly.
- The tech stack section is a single paragraph of one sentence; lint rules and skills hold the rest.
- The commands section shows at least one command in code.
- The file has at most 100 lines.

### Write a workspace file

```markdown
# @acme/widgets

This workspace holds the widget registry and its Vite plugin.

- The registry keeps widgets in insertion order; tests rely on it.
- Change `src/registry.ts` only together with its test.
```

- A file next to a `package.json` has the package `name` as its title.
- It has no heading below the title: a paragraph and a list of the rules that apply only in this workspace.
- It has at most 20 lines.

### Leave out what has another owner

- Headings about pull requests, commits, code style, coding conventions or testing fail `agents-md/skill-owned`: a skill holds those.
- Headings about structure, directories, layout or packages, and code blocks with a `├──` or `└──` tree, fail `agents-md/no-structure`: agents list files themselves, and a hand-kept list goes stale.
- Prose names no skill other than the `index` skill; link any other as `<skill:package#skill>`, or `agents-md/no-skill-names` fails.
- Write in English (`agents-md/english`), without dates or `as of` (`agents-md/no-time-sensitive`), and without `MUST`, `IMPORTANT`, `CRITICAL` or `MANDATORY` in capitals (`agents-md/no-shouting`).
- A path in an inline code span whose first segment exists, relative to the file or to the repository root, must exist completely (`agents-md/code-paths-exist`).

## Common Mistakes

### HIGH: sections in a workspace file

```markdown
# @acme/widgets

The widget registry.

## Rules

- Keep insertion order.
```

Every heading below the title of a non-root file fails `agents-md/workspace-shape`.
Remove the heading and keep the list.

### HIGH: a repository map in the root file

A `## Structure` or `## Packages` section, or a directory tree in a code block, fails `agents-md/no-structure`.
Delete it; state a rule only when a directory needs one.

### MEDIUM: a second paragraph in the tech stack section

Two sentences, or a list, under `## Tech stack` fail `agents-md/stack-sentence`.
Keep the base stack in one sentence and move tool details into the config or a skill.

### MEDIUM: a sections option that does not match the file

With `sections` set, a root file with an extra, missing or reordered level 2 heading fails `agents-md/sections`.
Fold the extra content into one of the configured sections or into a skill.

## Completion

`vp exec y8` prints no `agents-md/*` error for any `AGENTS.md` or `CLAUDE.md`.
A file that keeps failing `agents-md/length` holds detail that belongs in the code, a lint rule or a skill.

## 出典

- [the preset and its options](../../README.md)
