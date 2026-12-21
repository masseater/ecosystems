# @r_masseater/mdlct

This workspace holds the y8 rules for agent documents: the mdlct dialect of agent skills and the shape of `SKILL.md` and `AGENTS.md`, published as the `mdlct()` preset of the `./y8` subpath. Its commands archive links and write the TanStack Intent frontmatter of a packed package.

- The fixtures in `fixtures/` are the specification. Change the dialect by adding or changing a fixture and its `expected.json` first, then the code. Do not describe the dialect anywhere else in prose beyond the summary in the README.
- The rules are deterministic: they never guess, and they have no exceptions, suppressions or allow lists. Fix a false positive by narrowing what the rule matches.
- The rules use only the rule API of `@r_masseater/y8` and the presets of `@r_masseater/y8-rules`. Markdown-wide rules belong in y8-rules.
