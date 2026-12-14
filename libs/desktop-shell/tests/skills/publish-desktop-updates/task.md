# Publish updates of a desktop app

`sketchbook` is a Tauri 2 app on `@r_masseater/desktop-shell` in the repository `octo/sketchbook`, set up as the shell expects (`vite.config.ts` spreads `tauriAppConfig({ devPort: 1420, viewport: Option.none() })` and runs `tauriAppTasks()`). Its Cargo workspace is at the repository root. The one-time key job has already printed the updater public key `RWQf6LRCGA9i5ZsVz5AYB2lNGrchNbEcSkXEDLpUj8wqxcQ5eUfyuW4H`.

Make the app ready for its first release so the publish workflow builds the Windows installer and installed copies find later versions:

- `package.json` (the app's manifest; version `0.1.0`)
- `vite.config.ts`
- `src-tauri/tauri.conf.json` (the updater settings; the rest of the file is not graded)
- `src-tauri/tauri.release.conf.json`

## Check

A solution is the manifest, the Tauri config and the release config, kept as one value in [the fixture](../../../src/publish-updates/publish-desktop-updates.test.fixture.ts) (`tauriConf` and `releaseConf` hold the JSON of the two files). The Vite config is the one the skill gives, built in the test. [The task check](../../../src/publish-updates/publish-desktop-updates.test.ts) checks the three release tasks and the updater endpoint, writes the manifest as `apps/sketchbook/package.json` of a temporary git repository with a fake Tauri bundle (with a `.sig` only when the release config asks for updater artifacts), runs the collect half of `release:windows` there and reads what it collected. `CORRECT_RELEASE` must pass; `SCOPED_RELEASE`, `LATEST_RELEASE` and `UNSIGNED_RELEASE` must fail. To grade another solution, add its value to the fixture and a case to the test.
