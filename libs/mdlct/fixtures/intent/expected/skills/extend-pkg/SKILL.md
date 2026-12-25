---
name: extend-pkg
description: Use when a fixture needs a skill with metadata of its own.
license: MIT
metadata:
  keywords: intent, fixture
  stable: "true"
  hooks: '{"Stop":[{"command":"echo"}]}'
  type: core
  library: pkg-intent
  library_version: 1.2.3
sources:
  - docs/two words.md
  - src/index.ts
---

# extend-pkg

Read [the notes](../../docs/two%20words.md#top), [the entry][entry] and [a file above the package](../../../outside.md).

[entry]: ../../src/index.ts
