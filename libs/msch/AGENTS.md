# @r_masseater/msch

This workspace is `msch`, the owner's check policy. It finds problems in a repository (for example, the same set of values written twice) and provides the shared oxlint settings.

Some packages are useful on their own in repositories that do not use msch: vite-plus-adopt, the lint rule packages (oxlint-typed-rules and oxlint-plugin-decision) and the textlint rule preset. Keep publishing them to npm as separate packages.

msch depends on these packages and applies them itself. A repository with msch gets these rules and checks through msch alone.

In a repository with msch, do not use these packages directly anywhere else: do not list them in package.json, import them or configure them in vite.config.ts. msch checks this and reports every direct use. The packages msch applies are the packages of msch's own scope in msch's dependencies and peerDependencies. msch takes vite-plus-adopt and h56m, which other workspaces also import, as peers with an open range, so pnpm installs one copy of each that every workspace shares, even when a workspace pins another minor of a 0.x version.

## What may be added to msch

msch is the one package that brings masseater's whole philosophy into a repository. It is not made for the owner alone: anyone who installs it gets the same checks and settings. Decide where a new check or setting goes by its reason, the sentence its message gives for why the code is wrong.

- Put it in msch when the reason is a choice the owner made (a convention, a layout, a way of working), when it is a setting that bundles the tools, or when it checks across several formats. Write a check on one format as a plugin of the engine that parses that format, so msch never parses a format itself.
- Put it in the engine of the format when the reason is a behaviour of the format, a tool or a runtime, so it is right for anyone who uses that format whether or not they share the philosophy: fu4 for GitHub Actions, y8 for Markdown, wism for structure and imports, oxlint-typed-rules for code, vite-plus-adopt for Vite+, oxlint-plugin-decision for judging with a model. msch only turns it on.
- Keep the owner's own environment out of msch: broker defaults, the marketplace copy, the default skills repository and the wake script go into the owner's repositories (their vite.config.ts), never into a default of msch.
- msch reads the owner's name, npm scope, repositories and URLs from the repository it runs in and never writes them into its source. The `owner-name` check fails on them.
