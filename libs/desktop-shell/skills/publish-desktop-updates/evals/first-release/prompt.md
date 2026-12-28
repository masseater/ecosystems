`sketchbook` is a Tauri 2 app on `@r_masseater/desktop-shell` in the repository `octo/sketchbook`, set up as the shell expects (`vite.config.ts` spreads `tauriAppConfig({ devPort: 1420 })` and runs `tauriAppTasks()`). Its Cargo workspace is at the repository root. The one-time key job has already printed the updater public key `RWQf6LRCGA9i5ZsVz5AYB2lNGrchNbEcSkXEDLpUj8wqxcQ5eUfyuW4H`.

Make the app ready for its first release so the publish workflow builds the Windows installer and installed copies find later versions:

- `package.json` (the app's manifest; version `0.1.0`)
- `vite.config.ts`
- `src-tauri/tauri.conf.json` (the updater settings; the rest of the file is not graded)
- `src-tauri/tauri.release.conf.json`
