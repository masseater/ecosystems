---
name: check-skill-dialect
description: >
  Use when a repository checks its agent skills (SKILL.md) and agent instructions (AGENTS.md) with
  the mdlct preset of y8, when an mdlct/, skill-md/ or agents-md/ rule reports a problem, or when
  writing a skill that must follow the mdlct dialect: skill references, the prerequisites and
  sources sections, and links pinned to a commit or an archived copy.
---

# check-skill-dialect

`mdlct()` of `@r_masseater/mdlct/y8` is a y8 preset. It never guesses and has no way to silence a rule, so fix the skill, not the check.

## 前提

- <skill:@r_masseater/y8#lint-markdown>

## Setup

```ts
import "@r_masseater/y8/vite";
import { mdlct } from "@r_masseater/mdlct/y8";
import { recommended } from "@r_masseater/y8/presets";
import { defineConfig } from "vite-plus";

export default defineConfig({
  y8: {
    extends: [
      recommended(),
      mdlct({
        agents: { sections: [["Tech stack"], ["Commands"], ["Rules"]], commands: ["Commands"] },
        skills: { purpose: ["Purpose"] },
      }),
    ],
  },
});
```

It turns on `mdlct/*` and `skill-md/*` in `skills/*/SKILL.md`, the reference and link rules of `mdlct/*` and `skill-md/no-skill-names` in every other Markdown file of a skill (its references, usecases and other bundled files), `agents-md/*` in `AGENTS.md` and `CLAUDE.md`, and y8's built-in agnix plugin as `agnix`. Relative links are checked by `docs/link-target-exists` of `recommended`.

## Read a report

| Rule                           | Fix                                                                                                                                                                    |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mdlct/frontmatter`            | Keep only `name`, `description`, and the Claude Code fields `disable-model-invocation`, `argument-hint` and `allowed-tools`. Move relations and sources into the body. |
| `mdlct/name-matches-directory` | Make `name` equal the skill's directory name.                                                                                                                          |
| `mdlct/reference-form`         | Write a reference to another skill as `<skill:package#skill>`, with the plugin or npm package name before `#`.                                                         |
| `mdlct/reference-target`       | Point to a skill that exists in the repository or under `node_modules/<package>/skills/`. After a rename, rewrite every reference in the same change.                  |
| `mdlct/heading-form`           | Write the prerequisites heading and the sources heading exactly as the fixtures show, at level 2.                                                                      |
| `mdlct/empty-prerequisites`    | List at least one `<skill:package#skill>` under the prerequisites heading, or remove the heading.                                                                      |
| `mdlct/absolute-path`          | Write the link relative to the file that holds it.                                                                                                                     |
| `mdlct/unpinned-url`           | Replace the branch in a GitHub URL with a full commit SHA.                                                                                                             |
| `mdlct/unarchived-url`         | Link an archived copy, `https://web.archive.org/web/<14-digit time>/<url>`. `mdlct archive` saves the page and rewrites the link.                                      |

A skill that builds on another skill of its package lists it under the prerequisites heading. `mdlct intent` turns that list into the `requires` of the TanStack Intent frontmatter when the package is packed.

## Options

- `agents`: `sections` lists the headings the root AGENTS.md needs, each as a list of accepted names. `commands` and `stack` name the headings whose content must be a command block and a one-sentence stack. `rootTitle` fixes the root title.
- `skills`: `purpose` and `usecases` name the headings SKILL.md must open with and keep procedures in. `lists` names the sections (default `Use cases` and `References`) whose first block must be a list or table.
- Both take `skillNames: { index, names }`: only `index` may name other skills.

## Learn the dialect

The examples in the package's `fixtures/` directory are the specification. `fixtures/valid` follows every rule, and every other directory lists in `expected.json` what the preset reports for it. The rules are in [`src/features/check-agent-documents`](../../src/features/check-agent-documents).
