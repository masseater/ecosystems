`sketchbook` is a new Tauri 2 app that uses `@r_masseater/desktop-shell`. Its Rust entry already calls `desktop_shell::builder` with `Shell { name: "Sketchbook", window: "main", port }` and opens the window with `open_window(app, port, CAPABILITY)` in setup, where `CAPABILITY` is `src-tauri/capabilities/default.json`.

Write the three files the app still lacks so that `tauri dev` opens one window with the screen served by Vite on port 1420, and the app starts in a release build too:

- `vite.config.ts`
- `src-tauri/tauri.conf.json` (product name `Sketchbook`, identifier `dev.example.sketchbook`, screen built to `../dist`; the updater feed is `https://github.com/octo/sketchbook/releases/download/sketchbook-updater/latest.json` and its public key is `RWQf6LRCGA9i5ZsVz5AYB2lNGrchNbEcSkXEDLpUj8wqxcQ5eUfyuW4H` for now)
- `src-tauri/capabilities/default.json`, allowing the core permissions
