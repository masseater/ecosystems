# @r_masseater/mdlct

Checks that the agent skills (`SKILL.md`) of a repository follow the mdlct dialect, so that relations between skills and their sources stay machine-readable and links keep working.

It requires Node.js 26 or later.

```sh
vp dlx @r_masseater/mdlct check
```

## The dialect

- The frontmatter holds only `name` and `description`, plus the Claude Code fields `disable-model-invocation`, `argument-hint` and `allowed-tools` when a skill needs them. `name` equals the directory name.
- A skill points to another skill only as `<skill:package#skill>`, where `package` is the name of the Claude Code plugin or npm package that holds the skill. The skill must exist in the repository or under `node_modules/<package>/skills/`.
- Skills that must be read first and the sources whose content was taken in each go under one fixed level-2 heading.
- Relative links point to files that exist. A link to a file on GitHub is pinned to a full commit SHA, and a link to any other web page is an archived copy on `web.archive.org`.

The examples in `fixtures/` are the specification: each directory is a small repository, and its `expected.json` lists every problem `mdlct check` reports for it.

## Use it

```text
mdlct check [<directory>]
mdlct archive [<directory>]
mdlct audit [--cache <directory>] [<directory>]
mdlct audit-rules [--cache <directory>]
mdlct intent <directory>
```

`<directory>` is the repository to check and defaults to the current directory. Files that git ignores and files under a `fixtures` directory are skipped. It prints one line per problem with the file, the line, the rule and what to change, and exits with a failure when there is any.

`mdlct archive` fixes `unarchived-url`: it finds a snapshot of each such page on the Wayback Machine, asks the Wayback Machine to save the pages that have none, and rewrites the links to the snapshots. It prints each page with its snapshot and fails when a page could not be saved. Run it where `web.archive.org` is reachable. Where it is not, call the `archive-links` reusable workflow of masseater/ecosystems from a `workflow_dispatch` workflow of the repository and dispatch it on the branch: it saves the pages from GitHub Actions, and `mdlct archive` then finds the snapshots through `archive.org` alone.

`mdlct audit` asks a model, through the Claude Agent SDK, about mistakes a deterministic check cannot see, such as a skill named in prose instead of `<skill:package#skill>`. Install `@anthropic-ai/claude-agent-sdk` next to it. Decided answers are kept in `node_modules/.cache/mdlct-audit` and reused while the skill and the rule stay the same. `mdlct audit-rules` runs every audit rule against its examples in `fixtures/audit/` and reports where the model disagrees with them. Neither belongs in a check that blocks a push.

`mdlct intent` rewrites every `skills/**/SKILL.md` of a packed package with the frontmatter that [TanStack Intent](https://tanstack.com/intent/latest/docs/overview) reads: `metadata.type`, `metadata.library` and `metadata.library_version` from `package.json`, `requires` from the prerequisites section, and `sources` from relative links to files of the package. Fields outside the Agent Skills specification move under `metadata`. Run it on the unpacked tarball, never on the repository; msch does this when it packs a package.
