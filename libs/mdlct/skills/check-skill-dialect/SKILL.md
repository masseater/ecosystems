---
name: check-skill-dialect
description: >
  Use when a repository checks its agent skills (SKILL.md) with mdlct, when mdlct check reports a
  problem, or when writing a skill that must follow the mdlct dialect: skill references, the
  prerequisites and sources sections, and links pinned to a commit or an archived copy.
---

# check-skill-dialect

`mdlct check` reads every `SKILL.md` that git tracks in a repository and reports each place that breaks the dialect. It never guesses and has no way to silence a rule, so fix the skill, not the check.

```sh
vp dlx @r_masseater/mdlct check
```

## Read a report

Each line is `<file>:<line> <rule> <what to change>`.

| Rule                     | Fix                                                                                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontmatter`            | Keep only `name`, `description`, and the Claude Code fields `disable-model-invocation`, `argument-hint` and `allowed-tools`. Move relations and sources into the body. |
| `name-matches-directory` | Make `name` equal the skill's directory name.                                                                                                                          |
| `reference-form`         | Write a reference to another skill as `<skill:package#skill>`, with the plugin or npm package name before `#`.                                                         |
| `reference-target`       | Point to a skill that exists in the repository or under `node_modules/<package>/skills/`. After a rename, rewrite every reference in the same change.                  |
| `heading-form`           | Write the prerequisites heading and the sources heading exactly as the fixtures show, at level 2.                                                                      |
| `empty-prerequisites`    | List at least one `<skill:package#skill>` under the prerequisites heading, or remove the heading.                                                                      |
| `link-target`            | Point a relative link to a file that exists.                                                                                                                           |
| `absolute-path`          | Write the link relative to `SKILL.md`.                                                                                                                                 |
| `unpinned-url`           | Replace the branch in a GitHub URL with a full commit SHA.                                                                                                             |
| `unarchived-url`         | Link an archived copy, `https://web.archive.org/web/<14-digit time>/<url>`.                                                                                            |

## Learn the dialect

The examples in the package's [`fixtures/`](../../fixtures) directory are the specification. [`fixtures/valid`](../../fixtures/valid) follows every rule, and every other directory lists in `expected.json` what `mdlct check` reports for it. The rules are in [`src/features/check-skills`](../../src/features/check-skills).

## Audit what the check cannot see

```sh
vp dlx @r_masseater/mdlct audit
```

`mdlct audit` asks a model whether each skill breaks an audit rule, such as naming another skill in prose instead of `<skill:package#skill>`. Each line quotes the place it means. Fix the ones that are right; the model can be wrong, and a line marked `undecided` means it could not answer. It does not belong in `verify`.
