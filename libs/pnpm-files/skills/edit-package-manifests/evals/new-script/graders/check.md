---
type: llm
focus: trace
---

[The check](github:masseater/ecosystems/libs/pnpm-files/src/read-npm/edit-package-manifests.test.ts) runs each solution on a temporary package, under the describe block `skill task: edit-package-manifests`.

- Expected: After `addScript("app", "test", "vp test run")` the file holds `name`, `type`, and both `build` and `test` scripts.
- The mistake the skill warns about: Writing back what `readPackageJson` returned drops `type`; passing only `{ scripts: { test } }` to `updatePackageJson` drops `build`. The check fails for both.
