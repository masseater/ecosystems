# How skill files become pages

The parts of a skill that `intent-book` reads, and where each shows on the site. Change the skill, not the generated pages: the next build overwrites them.

## Which files are pages

- Every directory under `skills/` that holds a `SKILL.md` is a skill, at any depth. Its name is the directory path under `skills/`, such as `setup` or `setup/advanced`; the `name` in the frontmatter is not used. Its page is `/<package name>/<skill>/`.
- Every other `.md` file inside a skill directory, such as `references/detail.md` or `scripts/guide.md`, is a page of that skill at `/<package name>/<skill>/references/detail/`. The files of a nested skill belong to the nested skill, not to its parent.
- Files that are not Markdown are not pages; links to them go to GitHub. Directories without a `SKILL.md`, such as `skills/_artifacts/`, are not read; links into them go to GitHub as well.
- Each page also gets its Markdown file unchanged: `/<package name>/<skill>.md` for a `SKILL.md`, `/<package name>/<skill>/references/detail.md` for a reference.

## What a skill page shows

| Source                                                                 | On the page                                                                                                  |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| The first `#` heading of the body                                      | The page title; the skill name is used when the body has none                                                |
| `description`                                                          | The lead under the title, with line breaks folded into spaces; its first sentence is the row on the overview |
| `metadata.type`, or a top-level `type`                                 | A chip and the navigation group                                                                              |
| `metadata.library_version`, or a top-level `library_version`           | A `v<version>` chip                                                                                          |
| `requires`                                                             | "Read first" links                                                                                           |
| `sources`                                                              | A "Sources" list at the end                                                                                  |
| `##` and `###` headings                                                | The table of contents on the right                                                                           |
| A `###` heading that starts with `CRITICAL`, `HIGH`, `MEDIUM` or `LOW` | A severity mark on that heading                                                                              |

A reference page shows only its body, with the first `#` heading as the title and the file name without `.md` when it has none.

## Navigation groups and order

Skills are grouped by type in this order: `lifecycle`, `core`, `sub-skill`, `framework`, `composition`, `security`, then any other type in alphabetical order. A skill without a type goes into the group `other`, which sorts with those other types. A package whose skills carry no type at all shows one group, `other`; add `metadata.type` to the skills, or build from the packed or installed package when the types are added at pack time.

Inside a group, a skill comes after the skills it requires, then by name. Previous and next links follow the same order across the groups.

The overview lists under "Start here" the skills that require nothing and that another skill requires. The rest are listed by group.

## `requires`

Each entry is a skill name, or `<package>#<skill>`. Only the skills of the same package are linked, so `setup` and `<this package>#setup` link to this package's `setup`, and `@other/pkg#setup` does not. An entry that matches no skill of the package shows as code, not as a link, and does not change the order.

## `sources`

An entry written as `owner/repo:path`, such as `acme/mono:packages/kit/src/index.ts`, links to `https://github.com/owner/repo/blob/HEAD/path`. An entry whose path contains `*`, or that has another form, shows as code without a link.

## Content that does not reach the page

- Raw HTML in the Markdown is dropped. The `.md` copy keeps it.
- Links with a scheme other than `http:`, `https:` and `mailto:` lose their target.
- Code blocks are highlighted by their language; an unknown language is shown as plain text.
