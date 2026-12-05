---
name: apply-fu4-presets
description: >
  Use when a repository's fu4 config extends the recommended preset of @r_masseater/fu4/presets,
  or when fixing what their actionlint/, zizmor/ and practices/ rules report on GitHub
  Actions workflows, actions, Dependabot and pre-commit configs.
---

# apply-fu4-presets

`recommended()` returns a fu4 config that loads the actionlint, zizmor and practices plugins and
turns their rules on as errors. A config lists it in `extends`; its own `rules` and `overrides`
come after it and win.

## 前提

- <skill:@r_masseater/fu4#lint-workflows>

## Setup

```ts
import "@r_masseater/fu4/vite";
import { recommended } from "@r_masseater/fu4/presets";
import { defineConfig } from "vite-plus";

export default defineConfig({
  fu4: { extends: [recommended()] },
});
```

## Rules

- `actionlint/*` reports what actionlint reports, with the same messages and positions, and its
  shellcheck checks of `run:` scripts.
- `zizmor/*` reports zizmor's audits with its findings and positions.
- `practices/*`: `workflow-cancel` reports `cancel-in-progress: true` on a workflow that a push
  starts, because a cancelled run leaves the newest commit unchecked, and
  `full-history-checkout` reports `fetch-depth: 0`, because the download grows with the
  repository on every run.

The audits that query GitHub read a token from `ZIZMOR_GITHUB_TOKEN`, `GH_TOKEN` or
`GITHUB_TOKEN` and are skipped without one.

## Fixing reports

The rule name in brackets names the tool it comes from. A zizmor message ends with a link to
zizmor's documentation for that audit; for an `actionlint/` rule, read actionlint's
documentation for the check. Fix the workflow first. A `# zizmor: ignore[audit]` comment on the
line silences one zizmor finding. Turn a rule off in `overrides` only for files you have decided
to accept, and keep the globs narrow.

This skill describes [`src/app/presets.ts`](../../src/app/presets.ts).
