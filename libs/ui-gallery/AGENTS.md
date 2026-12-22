# @r_masseater/ui-gallery

This workspace renders each shared UI component of `@r_masseater/react-ui` in every variant and keeps one screenshot per component under `src/__screenshots__`. The `build-ui` skill in [masseater/agent-plugins](github:masseater/agent-plugins) links its situations table to these screenshots, so a model or the owner sees the real look without running anything.

- The tests of this workspace fail when a component's look changes and its screenshot does not. Update the screenshot in the same pull request with `vp test run --update` in this directory.
- When a component is added to or removed from those subpaths, add or remove its shot component in `src/*.test.tsx` and the row of the situations table in the `build-ui` skill.
