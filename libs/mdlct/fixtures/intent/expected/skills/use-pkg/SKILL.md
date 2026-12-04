---
name: use-pkg
description: Use when a fixture needs a skill with prerequisites and sources.
metadata:
  disable-model-invocation: "true"
  type: core
  library: pkg-intent
  library_version: 1.2.3
requires:
  - setup-pkg
sources:
  - src/index.ts
---

# use-pkg

## 前提

- <skill:pkg-intent#setup-pkg>
- <skill:other-pkg#elsewhere>

Read [the entry](../../src/index.ts#L1) and [the detail](references/detail.md).
See [the setup](../setup-pkg/SKILL.md) and [the site](https://example.com/).
