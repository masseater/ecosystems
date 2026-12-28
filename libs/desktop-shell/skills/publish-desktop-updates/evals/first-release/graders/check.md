---
type: llm
focus: trace
---

A solution is the manifest, the Tauri config and the release config, kept as one value in [the fixture](github:masseater/ecosystems/libs/desktop-shell/src/publish-updates/publish-desktop-updates.test.fixture.ts) (`tauriConf` and `releaseConf` hold the JSON of the two files). The Vite config is the one the skill gives, built in the test. [The task check](github:masseater/ecosystems/libs/desktop-shell/src/publish-updates/publish-desktop-updates.test.ts) checks the three release tasks and the updater endpoint, writes the manifest as `apps/sketchbook/package.json` of a temporary git repository with a fake Tauri bundle (with a `.sig` only when the release config asks for updater artifacts), runs the collect half of `release:windows` there and reads what it collected. `CORRECT_RELEASE` must pass; `SCOPED_RELEASE`, `LATEST_RELEASE` and `UNSIGNED_RELEASE` must fail. To grade another solution, add its value to the fixture and a case to the test.
