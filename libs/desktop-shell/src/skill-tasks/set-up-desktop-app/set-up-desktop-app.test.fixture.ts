/** @hime5 desktop-shell.test.set-up-desktop-app.build */
const BUILD = {
  devUrl: "http://localhost:1420",
  frontendDist: "../dist",
  beforeDevCommand: "vp dev",
  beforeBuildCommand: "vp run screen",
};

/** @hime5 desktop-shell.test.set-up-desktop-app.updater */
const UPDATER = {
  pubkey: "RWQf6LRCGA9i5ZsVz5AYB2lNGrchNbEcSkXEDLpUj8wqxcQ5eUfyuW4H",
  endpoints: [
    "https://github.com/octo/sketchbook/releases/download/sketchbook-updater/latest.json",
  ],
};

/** @hime5 desktop-shell.test.set-up-desktop-app.capability */
const CAPABILITY = {
  identifier: "default",
  windows: ["main"],
  permissions: ["core:default"],
};

/** @hime5 desktop-shell.test.set-up-desktop-app.tauri-conf */
const TAURI_CONF = {
  productName: "Sketchbook",
  identifier: "dev.example.sketchbook",
  build: BUILD,
  app: { windows: [{ label: "main", title: "Sketchbook", create: false }] },
  plugins: { updater: UPDATER },
};

/**
 * @hime5 desktop-shell.test.set-up-desktop-app.correct-shell
 * @internal
 */
export const CORRECT_SHELL = { devPort: 1420, tauriConf: TAURI_CONF, capability: CAPABILITY };

/**
 * @hime5 desktop-shell.test.set-up-desktop-app.port-mismatch-shell
 * @internal
 */
export const PORT_MISMATCH_SHELL = { devPort: 5173, tauriConf: TAURI_CONF, capability: CAPABILITY };

/**
 * @hime5 desktop-shell.test.set-up-desktop-app.created-window-shell
 * @internal
 */
export const CREATED_WINDOW_SHELL = {
  devPort: 1420,
  tauriConf: {
    productName: "Sketchbook",
    identifier: "dev.example.sketchbook",
    build: BUILD,
    app: { windows: [{ label: "main", title: "Sketchbook" }] },
    plugins: { updater: UPDATER },
  },
  capability: CAPABILITY,
};
