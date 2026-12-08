import { fileURLToPath } from "node:url";

import type { UserConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

/** @hime5 react-ui.browser-test-vite.fontconfig-file */
const FONTCONFIG_FILE = fileURLToPath(
  import.meta.resolve("@r_masseater/react-ui/browser-test/fonts.conf"),
);

/** @hime5 react-ui.browser-test-vite.font-home */
const FONT_HOME = fileURLToPath(
  new URL("..", import.meta.resolve("dejavu-fonts-ttf/ttf/DejaVuSans.ttf")),
);

/** @hime5 react-ui.browser-test-vite.allowed-mismatched-pixels */
const ALLOWED_MISMATCHED_PIXELS = 0.002;

export const browserTest = (viewport: Readonly<{ width: number; height: number }>): UserConfig => ({
  test: {
    api: { port: 0 },
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({
        launchOptions: { channel: "chrome", env: { FONTCONFIG_FILE, XDG_DATA_HOME: FONT_HOME } },
      }),
      instances: [{ browser: "chromium" }],
      viewport: { ...viewport },
      expect: {
        toMatchScreenshot: {
          comparatorName: "pixelmatch",
          comparatorOptions: { allowedMismatchedPixelRatio: ALLOWED_MISMATCHED_PIXELS },
        },
      },
    },
  },
});
