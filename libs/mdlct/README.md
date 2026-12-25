# @r_masseater/mdlct

Checks with [y8](https://www.npmjs.com/package/@r_masseater/y8) that the agent skills (`SKILL.md`) and agent instructions (`AGENTS.md`, `CLAUDE.md`) of a repository follow the mdlct dialect, so that relations between skills and their sources stay machine-readable and links keep working.

It requires Node.js 26 or later.

```ts
import { mdlct } from "@r_masseater/mdlct/y8";
import { defineConfig } from "@r_masseater/vpa";
import { y8 } from "@r_masseater/y8";
import { recommended } from "@r_masseater/y8-rules";

export default defineConfig({
  y8: { extends: [recommended(), mdlct()] },
  run: { tasks: { y8: y8().task } },
});
```

## Core Concepts

- **Dialect**: rules that `SKILL.md`, `AGENTS.md` and `CLAUDE.md` follow so that their relations can be read by a machine.
- **Skill reference**: `<skill:package#skill>`, the only way one skill names another.
- **Archived link**: an outside link that points at a fixed commit or a `web.archive.org` copy.

## The dialect

- The frontmatter holds only `name` and `description`, plus the Claude Code fields `disable-model-invocation`, `argument-hint` and `allowed-tools` when a skill needs them. `name` equals the directory name.
- A skill points to another skill only as `<skill:package#skill>`, where `package` is the name of the Claude Code plugin or npm package that holds the skill. The skill must exist in the repository or under `node_modules/<package>/skills/`.
- Skills that must be read first and the sources whose content was taken in each go under one fixed level-2 heading.
- Relative links point to files that exist. A link to a file on GitHub is pinned to a full commit SHA, and a link to any other web page is an archived copy on `web.archive.org`.
- The skill references and the links follow these rules in every Markdown file of a skill, the files it bundles as well as `SKILL.md`, and those files name other skills only through `<skill:package#skill>`.
- The documents under `usecases/` and `references/` of a skill use the same fixed headings. A use case starts with frontmatter that holds `description` and, for search words, `metadata.keywords`; so does a reference, except in a published package, where a reference has no frontmatter because TanStack Intent requires plain Markdown. Each use case and reference is linked from `SKILL.md` or from a document that `SKILL.md` reaches through relative links.

The examples in `fixtures/` are the specification: each directory is a small repository, and its `expected.json` lists every problem the preset reports for it.

## Commands

```text
mdlct archive [<directory>]
mdlct intent <directory>
```

`<directory>` is the repository and defaults to the current directory.

`mdlct archive` fixes `mdlct/unarchived-url`: it finds a snapshot of each such page on the Wayback Machine, asks the Wayback Machine to save the pages that have none, and rewrites the links to the snapshots. Only the destinations of links change: a URL in code or plain text stays, and so does everything written to a document while the command waits for a snapshot. A document that is deleted meanwhile or is not UTF-8 is left alone. The command prints each page with its snapshot and fails when a page could not be saved. Run it where `web.archive.org` is reachable. Where it is not, dispatch the `archive-links` workflow of masseater/ecosystems with the repository and branch: it saves the pages from GitHub Actions, and `mdlct archive` then finds the snapshots through `archive.org` alone.

`mdlct intent` rewrites every `skills/**/SKILL.md` of a packed package with the frontmatter that [TanStack Intent](https://tanstack.com/intent/latest/docs/overview) reads: `metadata.type`, `metadata.library` and `metadata.library_version` from `package.json`, `requires` from the prerequisites section, and `sources` from relative links to files of the package. Fields outside the Agent Skills specification move under `metadata` as text. A second run changes nothing, and a `SKILL.md` without valid frontmatter makes the command fail with the name of the file. Run it on the unpacked tarball, never on the repository; msch does this when it packs a package.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/mdlct": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.
