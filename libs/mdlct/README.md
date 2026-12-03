# @r_masseater/mdlct

Checks that the agent skills (`SKILL.md`) of a repository follow the mdlct dialect, so that relations between skills and their sources stay machine-readable and links keep working.

It requires Node.js 26 or later.

```sh
vp dlx @r_masseater/mdlct check
```

## The dialect

- The frontmatter holds only `name` and `description`, plus the Claude Code fields `disable-model-invocation`, `argument-hint` and `allowed-tools` when a skill needs them. `name` equals the directory name.
- A skill points to another skill only as `<skill:package#skill>`, where `package` is the name of the Claude Code plugin or npm package that holds the skill. The skill must exist in the repository or under `node_modules/<package>/skills/`.
- Skills that must be read first are listed under a heading written exactly `## 前提`. Sources whose content was taken in are listed under `## 出典`.
- Relative links point to files that exist. A link to a file on GitHub is pinned to a full commit SHA, and a link to any other web page is an archived copy on `web.archive.org`.

The examples in [`fixtures/`](fixtures) are the specification: each directory is a small repository, and its `expected.json` lists every problem `mdlct check` reports for it.

## Use it

```text
mdlct check [<directory>]
```

`<directory>` is the repository to check and defaults to the current directory. Files that git ignores are skipped. It prints one line per problem with the file, the line, the rule and what to change, and exits with a failure when there is any.
