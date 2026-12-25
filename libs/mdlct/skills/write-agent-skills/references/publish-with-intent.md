# Publishing skills with TanStack Intent

A package that ships skills to npm keeps the dialect in the repository, and `mdlct intent` turns each `SKILL.md` into the form TanStack Intent reads only in the packed copy.

## Ship the skills

- List each skill directory, or `skills`, in `files` of `package.json`, and keep the `tanstack-intent` keyword so that Intent finds the package.
- Give the README a section whose heading contains "skill" and that says how to load them; without it y8 reports `readme/agent-skills`.
- Link every file under `references/` directly from `SKILL.md`. The dialect accepts a reference that only another reference links, but `intent validate` rejects it.
- Link only files that the package ships. A link to a file outside `files` passes y8 in the repository and is dead in the installed package.

## Write the Intent frontmatter when packing

`mdlct intent <directory>` rewrites every `skills/**/SKILL.md` under `<directory>`. Run it on the unpacked tarball, never on the repository: in the repository the fields it adds fail `mdlct/frontmatter`. `msch publish` runs it when it packs. Without msch, pack, unpack, rewrite and pack again:

```sh
npm pack
tar -xzf acme-widgets-1.4.0.tgz
vp exec mdlct intent package
tar -czf acme-widgets-1.4.0.tgz package
```

For a skill like this in a package named `@acme/widgets` at version 1.4.0:

```markdown
---
name: configure-widgets
description: Use when a Vite app must register widgets with @acme/widgets.
disable-model-invocation: true
---

# configure-widgets

## 前提

- <skill:@acme/widgets#install-widgets>
- <skill:@acme/core#read-config>

Read [the registry](../../src/registry.ts) and [lazy widgets](references/lazy-widgets.md).
```

it writes:

```yaml
name: configure-widgets
description: Use when a Vite app must register widgets with @acme/widgets.
metadata:
  disable-model-invocation: "true"
  type: core
  library: "@acme/widgets"
  library_version: 1.4.0
requires:
  - install-widgets
sources:
  - src/registry.ts
```

- `requires` holds only the skills under `## 前提` that belong to the same package; skills of other packages stay as links in the body.
- `sources` holds the relative links anywhere in the body that resolve to files of the package, outside the skill's own directory and other than another skill's `SKILL.md`.
- Fields outside the Agent Skills specification move under `metadata` as strings, and a skill nested below another skill directory gets `type: sub-skill`.
- A `SKILL.md` without frontmatter, or with frontmatter that is not a valid YAML mapping, stops the command with the name of the file.

Check the packed result with `intent validate` from `@tanstack/intent` on the unpacked `package/skills`.
