---
type: llm
focus: trace
---

A solution is the dev port that `vite.config.ts` passes to `tauriAppConfig`, the Tauri config and the capability, kept as one value in [the fixture](github:masseater/ecosystems/libs/desktop-shell/src/skill-tasks/set-up-desktop-app/set-up-desktop-app.test.fixture.ts). [The task check](github:masseater/ecosystems/libs/desktop-shell/src/skill-tasks/set-up-desktop-app/set-up-desktop-app.test.ts) builds the Vite config the way the skill writes it from that port and checks it against the Tauri config and the capability. `CORRECT_SHELL` must pass; `CREATED_WINDOW_SHELL` (first window without `"create": false`) and `PORT_MISMATCH_SHELL` (Vite on 5173) must fail. To grade another solution, add its value to the fixture and a case to the test.
