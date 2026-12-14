/** @hime5 desktop-shell.test.publish-desktop-updates.pubkey */
const PUBKEY = "RWQf6LRCGA9i5ZsVz5AYB2lNGrchNbEcSkXEDLpUj8wqxcQ5eUfyuW4H";

/** @hime5 desktop-shell.test.publish-desktop-updates.manifest */
const MANIFEST = { name: "sketchbook", version: "0.1.0", private: true, type: "module" };

/** @hime5 desktop-shell.test.publish-desktop-updates.signed */
const SIGNED = { bundle: { createUpdaterArtifacts: true } };

/** @hime5 desktop-shell.test.publish-desktop-updates.feed */
const FEED = "https://github.com/octo/sketchbook/releases/download/sketchbook-updater/latest.json";

/**
 * @hime5 desktop-shell.test.publish-desktop-updates.correct-release
 * @internal
 */
export const CORRECT_RELEASE = {
  manifest: MANIFEST,
  tauriConf: { plugins: { updater: { pubkey: PUBKEY, endpoints: [FEED] } } },
  releaseConf: SIGNED,
};

/**
 * @hime5 desktop-shell.test.publish-desktop-updates.scoped-release
 * @internal
 */
export const SCOPED_RELEASE = {
  manifest: { name: "@octo/sketchbook", version: "0.1.0", private: true, type: "module" },
  tauriConf: {
    plugins: {
      updater: {
        pubkey: PUBKEY,
        endpoints: [
          "https://github.com/octo/sketchbook/releases/download/@octo/sketchbook-updater/latest.json",
        ],
      },
    },
  },
  releaseConf: SIGNED,
};

/**
 * @hime5 desktop-shell.test.publish-desktop-updates.latest-release
 * @internal
 */
export const LATEST_RELEASE = {
  manifest: MANIFEST,
  tauriConf: {
    plugins: {
      updater: {
        pubkey: PUBKEY,
        endpoints: ["https://github.com/octo/sketchbook/releases/latest/download/latest.json"],
      },
    },
  },
  releaseConf: SIGNED,
};

/**
 * @hime5 desktop-shell.test.publish-desktop-updates.unsigned-release
 * @internal
 */
export const UNSIGNED_RELEASE = {
  manifest: MANIFEST,
  tauriConf: { plugins: { updater: { pubkey: PUBKEY, endpoints: [FEED] } } },
  releaseConf: { bundle: { targets: ["nsis"] } },
};
